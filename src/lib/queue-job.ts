import { Prisma } from '@/generated/prisma/client'
import { assertContract, buildApplyPayload, buildScanPayload } from './jobs'
import { prisma } from './prisma'

export async function queueJob(input: {
  type: 'APPLY' | 'CHECK' | 'HOSTKEY_SCAN'
  serverIds: string[]
  terminateSessions: boolean
  createdById: string | null
}) {
  const servers = await prisma.server.findMany({ where: { id: { in: input.serverIds }, enabled: true } })
  if (!servers.length) throw new Error('no enabled servers selected')
  if (input.type === 'HOSTKEY_SCAN') {
    const payload = buildScanPayload(servers.map((server) => ({ name: server.name, address: server.address, port: server.port })))
    assertContract(payload)
    return prisma.deployJob.create({ data: { type: 'HOSTKEY_SCAN', payload: payload as Prisma.InputJsonValue, createdById: input.createdById } })
  }
  const [accounts, installs] = await Promise.all([
    prisma.accountState.findMany({ where: { serverId: { in: servers.map((server) => server.id) } } }),
    prisma.keyInstallation.findMany({
      where: { serverId: { in: servers.map((server) => server.id) } },
      include: { key: true },
    }),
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
    serverIds: servers.map((server) => server.id),
    terminateSessions: input.terminateSessions,
  })
  assertContract(payload)
  return prisma.deployJob.create({ data: { type: input.type, payload: payload as Prisma.InputJsonValue, createdById: input.createdById } })
}
