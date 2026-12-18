import { UNIX_USERNAME } from './protected-accounts'

export type SyncWarning = { username: string; reason: string }

export type RemoteKcUser = {
  id: string
  username: string
  email?: string | null
  firstName?: string | null
  lastName?: string | null
  enabled: boolean
}

export type ExistingSyncUser = {
  id: string
  keycloakSub: string | null
  username: string
  unixUsername: string | null
  source: string
}

export type PlannedUser = {
  keycloakSub: string
  username: string
  displayName: string
  email: string | null
  enabled: boolean
  unixUsername: string | null
  setUnix: boolean
}

export function planKeycloakUsers(input: {
  remote: RemoteKcUser[]
  existing: ExistingSyncUser[]
  protectedAccounts: Set<string>
}): { upserts: PlannedUser[]; disableIds: string[]; warnings: SyncWarning[]; stats: Record<string, number> } {
  const warnings: SyncWarning[] = []
  if (input.remote.length === 0) {
    warnings.push({ username: '*', reason: 'Keycloak returned no users; refusing to disable existing users' })
    return { upserts: [], disableIds: [], warnings, stats: { created: 0, updated: 0, disabled: 0, skipped: 1 } }
  }

  const taken = new Set(input.existing.map((user) => user.unixUsername).filter((name): name is string => !!name))
  const bySub = new Map(input.existing.filter((user) => user.keycloakSub).map((user) => [user.keycloakSub as string, user]))
  const upserts: PlannedUser[] = []
  const seen = new Set<string>()
  let created = 0
  let updated = 0

  for (const user of input.remote) {
    if (!user.id || !user.username) {
      warnings.push({ username: user.username || '(blank)', reason: 'missing id or username' })
      continue
    }
    seen.add(user.id)
    const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username
    const existing = bySub.get(user.id)
    if (existing) {
      updated += 1
      upserts.push({
        keycloakSub: user.id,
        username: user.username,
        displayName,
        email: user.email || null,
        enabled: user.enabled,
        unixUsername: existing.unixUsername,
        setUnix: false,
      })
      continue
    }
    const unixUsername = chooseUnix(user.username, input.protectedAccounts, taken, warnings)
    if (unixUsername) taken.add(unixUsername)
    created += 1
    upserts.push({
      keycloakSub: user.id,
      username: user.username,
      displayName,
      email: user.email || null,
      enabled: user.enabled,
      unixUsername,
      setUnix: true,
    })
  }

  const disableIds = input.existing
    .filter((user) => user.source === 'KEYCLOAK' && user.keycloakSub && !seen.has(user.keycloakSub))
    .map((user) => user.id)

  return {
    upserts,
    disableIds,
    warnings,
    stats: { created, updated, disabled: disableIds.length, skipped: warnings.length },
  }
}

function chooseUnix(username: string, protectedAccounts: Set<string>, taken: Set<string>, warnings: SyncWarning[]): string | null {
  if (!UNIX_USERNAME.test(username)) {
    warnings.push({ username, reason: 'username is not a valid linux account name; unix username left unset' })
    return null
  }
  if (protectedAccounts.has(username)) {
    warnings.push({ username, reason: 'username is a protected account; unix username left unset' })
    return null
  }
  if (taken.has(username)) {
    warnings.push({ username, reason: 'unix username already used by another user; left unset' })
    return null
  }
  return username
}

export type RemoteGroup = { path: string; name: string; memberSubs: string[] }

export function planKeycloakGroups(input: {
  remote: RemoteGroup[]
  usersBySub: Map<string, string>
  existing: { id: string; keycloakPath: string | null; name: string; source: string }[]
}): {
  groups: { path: string; name: string; memberIds: string[] }[]
  missingPaths: string[]
  warnings: SyncWarning[]
} {
  const warnings: SyncWarning[] = []
  const keycloakExisting = input.existing.filter((group) => group.source === 'KEYCLOAK' && group.keycloakPath)
  if (input.remote.length === 0) {
    if (keycloakExisting.length) {
      warnings.push({ username: '*', reason: 'Keycloak returned no groups; leaving existing group membership unchanged' })
    }
    return { groups: [], missingPaths: [], warnings }
  }

  const used = new Set(input.existing.map((group) => group.name))
  const groups = input.remote.map((group) => {
    const current = keycloakExisting.find((item) => item.keycloakPath === group.path)
    const name = current?.name || uniqueGroupName(group.name || group.path, group.path, used)
    const memberIds: string[] = []
    for (const sub of group.memberSubs) {
      const userId = input.usersBySub.get(sub)
      if (!userId) {
        warnings.push({ username: group.path, reason: `member ${sub} is not a synced user` })
        continue
      }
      memberIds.push(userId)
    }
    return { path: group.path, name, memberIds }
  })
  const remotePaths = new Set(input.remote.map((group) => group.path))
  const missingPaths = keycloakExisting.map((group) => group.keycloakPath as string).filter((path) => !remotePaths.has(path))
  return { groups, missingPaths, warnings }
}

function uniqueGroupName(name: string, path: string, used: Set<string>): string {
  const base = name.replace(/[^A-Za-z0-9._-]/g, '') || 'group'
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let alt = path.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-|-$/g, '') || 'group'
  let candidate = alt
  let index = 2
  while (used.has(candidate)) {
    candidate = `${alt}-${index}`
    index += 1
  }
  used.add(candidate)
  return candidate
}

export type RemoteServer = { netboxId: string; name: string; address: string; enabled: boolean }

export function planNetbox(input: {
  remote: RemoteServer[]
  existing: { id: string; name: string; netboxId: string | null; source: string }[]
}): {
  upserts: RemoteServer[]
  disableIds: string[]
  warnings: SyncWarning[]
} {
  const warnings: SyncWarning[] = []
  const imported = input.existing.filter((server) => server.source === 'NETBOX' && server.netboxId)
  if (input.remote.length === 0) {
    if (imported.length) {
      warnings.push({ username: '*', reason: 'NetBox returned no servers; refusing to disable previously imported servers' })
    }
    return { upserts: [], disableIds: [], warnings }
  }

  const names = new Map(input.existing.map((server) => [server.name, server]))
  const upserts: RemoteServer[] = []
  const seen = new Set<string>()
  for (const server of input.remote) {
    if (!server.netboxId || !server.name || !server.address) {
      warnings.push({ username: server.name || server.netboxId || '(blank)', reason: 'missing name, id, or address' })
      continue
    }
    const owner = names.get(server.name)
    if (owner && owner.netboxId !== server.netboxId) {
      warnings.push({ username: server.name, reason: 'name is already used by a different server' })
      continue
    }
    seen.add(server.netboxId)
    upserts.push(server)
    names.set(server.name, { id: owner?.id || server.netboxId, name: server.name, netboxId: server.netboxId, source: 'NETBOX' })
  }
  const disableIds = imported.filter((server) => server.netboxId && !seen.has(server.netboxId)).map((server) => server.id)
  return { upserts, disableIds, warnings }
}

export async function eachIsolated<T extends { username?: string }>(
  items: T[],
  apply: (item: T) => Promise<void>,
): Promise<SyncWarning[]> {
  const warnings: SyncWarning[] = []
  for (const item of items) {
    try {
      await apply(item)
    } catch (error) {
      warnings.push({
        username: item.username || '(unknown)',
        reason: error instanceof Error ? error.message : 'failed',
      })
    }
  }
  return warnings
}
