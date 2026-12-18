export type AccessUser = {
  id: string
  unixUsername: string | null
  enabled: boolean
}

export type AccessKey = {
  id: string
  sshUserId: string
  publicKey: string
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED'
  expiresAt: Date | null
}

export type AccessGrantInput = {
  sshUserId?: string | null
  groupId?: string | null
  serverId?: string | null
  tag?: string | null
  accountMode: 'PERSONAL' | 'SHARED'
  remoteUser?: string | null
}

export type AccessServer = {
  id: string
  name: string
  tags: string[]
  enabled: boolean
}

export type ExistingAccount = {
  serverId: string
  account: string
  forceLocked: boolean
}

export type ExistingInstall = {
  keyId: string
  serverId: string
  account: string
}

export type DesiredAccount = {
  serverId: string
  account: string
  desired: 'PRESENT' | 'LOCKED'
}

export type DesiredInstall = {
  keyId: string
  serverId: string
  account: string
  mode: 'personal' | 'shared'
  desired: 'PRESENT' | 'ABSENT'
}

export function keyIsActive(key: AccessKey, now: Date): boolean {
  if (key.status !== 'ACTIVE') return false
  if (key.expiresAt && key.expiresAt.getTime() <= now.getTime()) return false
  return true
}

export function grantBlockReason(input: {
  accountMode: 'PERSONAL' | 'SHARED'
  remoteUser?: string | null
  unixUsername?: string | null
  protectedAccounts: Set<string>
}): string | null {
  if (input.accountMode === 'PERSONAL') {
    if (input.remoteUser) return 'personal grants cannot set a remote user'
    if (!input.unixUsername) return 'user has no unix username; personal grants are refused'
    if (input.protectedAccounts.has(input.unixUsername)) return 'unix username is a protected account'
    return null
  }
  if (!input.remoteUser) return 'shared grants require an existing remote user'
  if (input.protectedAccounts.has(input.remoteUser)) return 'remote user is a protected account'
  return null
}

export function computeDesired(input: {
  now?: Date
  users: AccessUser[]
  keys: AccessKey[]
  members: { groupId: string; sshUserId: string }[]
  grants: AccessGrantInput[]
  servers: AccessServer[]
  existingAccounts: ExistingAccount[]
  existingInstalls: ExistingInstall[]
}): { accounts: DesiredAccount[]; installations: DesiredInstall[] } {
  const now = input.now ?? new Date()
  const users = new Map(input.users.map((user) => [user.id, user]))
  const membersByGroup = new Map<string, string[]>()
  for (const member of input.members) {
    const list = membersByGroup.get(member.groupId) ?? []
    list.push(member.sshUserId)
    membersByGroup.set(member.groupId, list)
  }
  const activeKeys = new Map<string, AccessKey[]>()
  for (const key of input.keys) {
    const user = users.get(key.sshUserId)
    if (!user?.enabled || !keyIsActive(key, now)) continue
    const list = activeKeys.get(key.sshUserId) ?? []
    list.push(key)
    activeKeys.set(key.sshUserId, list)
  }

  const accounts: DesiredAccount[] = []
  const installations: DesiredInstall[] = []

  for (const server of input.servers) {
    const personal = new Map<string, string>()
    const shared = new Map<string, Map<string, AccessKey>>()
    const grants = input.grants.filter((grant) => {
      if (grant.serverId && grant.serverId === server.id) return true
      return !!grant.tag && server.tags.includes(grant.tag)
    })

    for (const grant of grants) {
      const userIds = grant.sshUserId ? [grant.sshUserId] : grant.groupId ? membersByGroup.get(grant.groupId) ?? [] : []
      for (const userId of userIds) {
        const user = users.get(userId)
        if (!user?.enabled) continue
        if (grant.accountMode === 'PERSONAL') {
          if (!user.unixUsername) continue
          personal.set(user.unixUsername, user.id)
        } else if (grant.remoteUser) {
          const bucket = shared.get(grant.remoteUser) ?? new Map<string, AccessKey>()
          for (const key of activeKeys.get(user.id) ?? []) bucket.set(key.id, key)
          shared.set(grant.remoteUser, bucket)
        }
      }
    }

    const existingAccounts = input.existingAccounts.filter((account) => account.serverId === server.id)
    const forced = new Map(existingAccounts.map((account) => [account.account, account.forceLocked]))
    const names = new Set<string>([...personal.keys(), ...existingAccounts.map((account) => account.account)])
    const present = new Set<string>()
    for (const name of names) {
      const desired = personal.has(name) && !forced.get(name) ? 'PRESENT' : 'LOCKED'
      if (desired === 'PRESENT') present.add(name)
      accounts.push({ serverId: server.id, account: name, desired })
    }

    const wanted = new Map<string, DesiredInstall>()
    for (const [unix, userId] of personal) {
      if (!present.has(unix)) continue
      for (const key of activeKeys.get(userId) ?? []) {
        wanted.set(`${key.id}|${unix}`, {
          keyId: key.id,
          serverId: server.id,
          account: unix,
          mode: 'personal',
          desired: 'PRESENT',
        })
      }
    }
    for (const [account, keys] of shared) {
      if (names.has(account) && !present.has(account)) continue
      for (const key of keys.values()) {
        wanted.set(`${key.id}|${account}`, {
          keyId: key.id,
          serverId: server.id,
          account,
          mode: 'shared',
          desired: 'PRESENT',
        })
      }
    }

    const seen = new Set<string>()
    for (const install of input.existingInstalls.filter((item) => item.serverId === server.id)) {
      const id = `${install.keyId}|${install.account}`
      seen.add(id)
      installations.push(
        wanted.get(id) ?? {
          keyId: install.keyId,
          serverId: server.id,
          account: install.account,
          mode: names.has(install.account) ? 'personal' : 'shared',
          desired: 'ABSENT',
        },
      )
    }
    for (const [id, want] of wanted) {
      if (!seen.has(id)) installations.push(want)
    }
  }

  return { accounts, installations }
}
