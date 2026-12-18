import { protectedAccountSet } from './protected-accounts'
import { prisma } from './prisma'
import { reconcile } from './reconcile'
import { eachIsolated, planKeycloakGroups, planKeycloakUsers, type RemoteKcUser } from './sync-plan'

export function keycloakAdminBase(issuer: string): string {
  const url = new URL(issuer)
  const match = url.pathname.match(/\/realms\/([^/]+)\/?$/)
  if (!match) throw new Error('KEYCLOAK_ISSUER must end with /realms/{realm}')
  return `${url.origin}/admin/realms/${decodeURIComponent(match[1])}`
}

async function token(issuer: string): Promise<string> {
  const clientId = process.env.KEYCLOAK_SYNC_CLIENT_ID
  const clientSecret = process.env.KEYCLOAK_SYNC_SECRET
  if (!clientId || !clientSecret) throw new Error('Keycloak sync client is not configured')
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  })
  const response = await fetch(`${issuer.replace(/\/$/, '')}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error(`Keycloak token request failed (${response.status})`)
  const json = (await response.json()) as { access_token?: string }
  if (!json.access_token) throw new Error('Keycloak token response had no access_token')
  return json.access_token
}

async function paged<T>(url: string, accessToken: string): Promise<T[]> {
  const items: T[] = []
  for (let first = 0; first < 10000; first += 100) {
    const pageUrl = new URL(url)
    pageUrl.searchParams.set('first', String(first))
    pageUrl.searchParams.set('max', '100')
    const response = await fetch(pageUrl, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) throw new Error(`Keycloak request failed (${response.status})`)
    const page = (await response.json()) as T[]
    items.push(...page)
    if (page.length < 100) break
  }
  return items
}

export async function syncKeycloak(): Promise<{ id: string }> {
  const issuer = process.env.KEYCLOAK_ISSUER
  if (!issuer) throw new Error('KEYCLOAK_ISSUER is not set')
  const run = await prisma.syncRun.create({
    data: { source: 'KEYCLOAK', status: 'RUNNING', stats: {}, warnings: [] },
  })
  try {
    const accessToken = await token(issuer)
    const base = keycloakAdminBase(issuer)
    const remote = await paged<RemoteKcUser>(`${base}/users`, accessToken)
    const existing = await prisma.sshUser.findMany()
    const plan = planKeycloakUsers({ remote, existing, protectedAccounts: protectedAccountSet() })
    const applyWarnings = await eachIsolated(plan.upserts, async (user) => {
      const current = existing.find((item) => item.keycloakSub === user.keycloakSub)
      if (current) {
        await prisma.sshUser.update({
          where: { id: current.id },
          data: {
            username: user.username,
            displayName: user.displayName,
            email: user.email,
            enabled: user.enabled,
          },
        })
        return
      }
      await prisma.sshUser.create({
        data: {
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          keycloakSub: user.keycloakSub,
          source: 'KEYCLOAK',
          enabled: user.enabled,
          unixUsername: user.setUnix ? user.unixUsername : null,
        },
      })
    })
    if (plan.disableIds.length) {
      await prisma.sshUser.updateMany({ where: { id: { in: plan.disableIds } }, data: { enabled: false } })
    }
    const groupWarnings = await syncGroups(base, accessToken)
    const warnings = [...plan.warnings, ...applyWarnings, ...groupWarnings]
    await reconcile()
    await prisma.syncRun.update({
      where: { id: run.id },
      data: { status: 'SUCCEEDED', stats: plan.stats, warnings, finishedAt: new Date() },
    })
    return { id: run.id }
  } catch (error) {
    await prisma.syncRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        error: error instanceof Error ? error.message : 'sync failed',
        finishedAt: new Date(),
      },
    })
    throw error
  }
}

async function syncGroups(base: string, accessToken: string) {
  const root = process.env.KEYCLOAK_SYNC_GROUP_ROOT?.trim()
  if (!root) return []
  const remoteGroups = await paged<{ id: string; name: string; path: string }>(`${base}/groups`, accessToken)
  const matched = remoteGroups.filter((group) => group.path === root || group.path.startsWith(`${root.replace(/\/$/, '')}/`))
  const withMembers = []
  const warnings = []
  for (const group of matched) {
    try {
      const members = await paged<{ id: string }>(`${base}/groups/${group.id}/members`, accessToken)
      withMembers.push({ path: group.path, name: group.name, memberSubs: members.map((member) => member.id) })
    } catch (error) {
      warnings.push({ username: group.path, reason: error instanceof Error ? error.message : 'member lookup failed' })
    }
  }
  const users = await prisma.sshUser.findMany({ where: { keycloakSub: { not: null } } })
  const existing = await prisma.group.findMany()
  const plan = planKeycloakGroups({
    remote: withMembers,
    usersBySub: new Map(users.map((user) => [user.keycloakSub as string, user.id])),
    existing,
  })
  for (const group of plan.groups) {
    try {
      const saved = await prisma.group.upsert({
        where: { keycloakPath: group.path },
        create: { name: group.name, source: 'KEYCLOAK', keycloakPath: group.path },
        update: {},
      })
      await prisma.groupMember.deleteMany({ where: { groupId: saved.id } })
      if (group.memberIds.length) {
        await prisma.groupMember.createMany({
          data: group.memberIds.map((sshUserId) => ({ groupId: saved.id, sshUserId })),
          skipDuplicates: true,
        })
      }
    } catch (error) {
      warnings.push({ username: group.path, reason: error instanceof Error ? error.message : 'group sync failed' })
    }
  }
  return [...warnings, ...plan.warnings]
}
