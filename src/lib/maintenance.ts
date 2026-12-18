import { Prisma } from '@/generated/prisma/client'
import { prisma } from './prisma'
import { reconcile } from './reconcile'
import { expiringSoon, planExpiry } from './expiry'
import { sendSyslog } from './syslog'
import { syncKeycloak } from './keycloak-sync'
import { syncNetbox } from './netbox-sync'
import { assertContract, buildApplyPayload } from './jobs'

export async function runMaintenance(): Promise<Record<string, unknown>> {
  const now = new Date()
  const keys = await prisma.sshKey.findMany()
  const expiry = planExpiry(keys, now)
  if (expiry.expireIds.length) {
    await prisma.sshKey.updateMany({
      where: { id: { in: expiry.expireIds } },
      data: { status: 'EXPIRED' },
    })
    await sendSyslog('warning', 'key.expired', { keyIds: expiry.expireIds, count: expiry.expireIds.length })
  }
  await reconcile()

  const warnDays = Number(process.env.EXPIRY_WARN_DAYS || 14)
  const soon = expiringSoon(await prisma.sshKey.findMany(), now, warnDays)
  if (soon.length) {
    await sendSyslog('warning', 'key.expiring', {
      days: warnDays,
      keys: soon.map((key) => ({ id: key.id, fingerprint: key.fingerprint, expiresAt: key.expiresAt })),
    })
  }

  let queuedJob: string | null = null
  if (process.env.AUTO_DEPLOY_ON_EXPIRY === 'true' && expiry.expireIds.length) {
    const servers = await prisma.server.findMany({ where: { enabled: true } })
    const affected = await prisma.keyInstallation.findMany({
      where: { keyId: { in: expiry.expireIds } },
      select: { serverId: true },
    })
    const serverIds = [...new Set(affected.map((row) => row.serverId))]
    if (serverIds.length) {
      queuedJob = await queueApply(serverIds, servers.map((server) => server.id).filter((id) => serverIds.includes(id)))
    }
  }

  const cutoff = new Date(now.getTime() - Number(process.env.STALE_RUNNER_MINUTES || 10) * 60 * 1000)
  const runners = await prisma.runner.findMany({ where: { revokedAt: null } })
  const stale = runners.filter((runner) => !runner.lastSeenAt || runner.lastSeenAt < cutoff)
  if (stale.length) {
    await sendSyslog('warning', 'runner.stale', { runners: stale.map((runner) => ({ name: runner.name, lastSeenAt: runner.lastSeenAt })) })
  }

  await prisma.oneTimeDownload.deleteMany({ where: { expiresAt: { lt: now } } })
  await prisma.sshKey.updateMany({
    where: {
      escrow: false,
      encPrivateKey: { not: null },
      downloads: { none: { usedAt: null, expiresAt: { gt: now } } },
    },
    data: { encPrivateKey: null, encPassphrase: null },
  })

  const sync: Record<string, string> = {}
  if (process.env.KEYCLOAK_SYNC_CLIENT_ID && process.env.KEYCLOAK_SYNC_SECRET) {
    try {
      const result = await syncKeycloak()
      sync.keycloak = result.id
    } catch (error) {
      sync.keycloak = error instanceof Error ? error.message : 'failed'
    }
  }
  if (process.env.NETBOX_URL && process.env.NETBOX_TOKEN) {
    try {
      const result = await syncNetbox()
      sync.netbox = result.id
    } catch (error) {
      sync.netbox = error instanceof Error ? error.message : 'failed'
    }
  }

  return { expired: expiry.expireIds.length, expiringSoon: soon.length, staleRunners: stale.length, queuedJob, sync }
}

async function queueApply(serverIds: string[], allowed: string[]): Promise<string | null> {
  const [servers, accounts, installs] = await Promise.all([
    prisma.server.findMany({ where: { id: { in: allowed }, enabled: true } }),
    prisma.accountState.findMany({ where: { serverId: { in: allowed } } }),
    prisma.keyInstallation.findMany({ where: { serverId: { in: allowed } }, include: { key: true } }),
  ])
  const payload = buildApplyPayload({
    servers: servers.map((server) => ({
      id: server.id,
      name: server.name,
      address: server.address,
      port: server.port,
      hostKeys: Array.isArray(server.hostKeys) ? (server.hostKeys as string[]) : [],
      enabled: server.enabled,
    })),
    accounts: accounts.map((account) => ({ serverId: account.serverId, account: account.account, desired: account.desired })),
    installations: installs.map((install) => ({
      serverId: install.serverId,
      account: install.account,
      desired: install.desired,
      publicKey: install.key.publicKey,
    })),
    serverIds,
    terminateSessions: true,
  })
  if (!Object.keys(payload.hosts).length) return null
  assertContract(payload)
  const job = await prisma.deployJob.create({ data: { type: 'APPLY', payload: payload as Prisma.InputJsonValue, createdById: null } })
  return job.id
}
