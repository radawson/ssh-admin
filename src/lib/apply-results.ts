import { Prisma } from '@/generated/prisma/client'
import { hostKeyDecision } from './hostkeys'
import { interpretResults, type ApplyPayload } from './jobs'
import { prisma } from './prisma'

type JobRecord = {
  id: string
  type: 'APPLY' | 'CHECK' | 'HOSTKEY_SCAN'
  payload: unknown
}

export async function applyJobResult(job: JobRecord, body: { ok: boolean; error?: string | null; results?: unknown }) {
  const results = (body.results && typeof body.results === 'object' ? body.results : {}) as {
    records?: { host?: string; ok?: boolean }[]
    hostKeys?: Record<string, string[]>
  }
  const interpreted = interpretResults({
    jobType: job.type,
    payload: (job.payload || {}) as ApplyPayload,
    results,
    ok: body.ok,
  })

  if (job.type === 'HOSTKEY_SCAN') {
    for (const [name, keys] of Object.entries(interpreted.hostKeys)) {
      if (!Array.isArray(keys)) continue
      const server = await prisma.server.findUnique({ where: { name } })
      if (!server) continue
      const approved = Array.isArray(server.hostKeys) ? (server.hostKeys as string[]) : []
      await prisma.server.update({
        where: { id: server.id },
        data: { pendingHostKeys: keys, hostKeyStatus: hostKeyDecision(approved, keys) },
      })
    }
  } else if (interpreted.updateActual) {
    const names = [...new Set([...interpreted.accounts.map((account) => account.serverName), ...interpreted.keys.map((key) => key.serverName)])]
    const servers = await prisma.server.findMany({ where: { name: { in: names } } })
    const byName = new Map(servers.map((server) => [server.name, server]))
    for (const account of interpreted.accounts) {
      if (account.mode !== 'personal') continue
      const server = byName.get(account.serverName)
      if (!server) continue
      await prisma.accountState.updateMany({
        where: { serverId: server.id, account: account.account },
        data: { actual: account.actual, lastJobId: job.id },
      })
    }
    for (const key of interpreted.keys) {
      const server = byName.get(key.serverName)
      if (!server) continue
      const found = await prisma.sshKey.findFirst({ where: { publicKey: key.publicKey }, select: { id: true } })
      if (!found) continue
      await prisma.keyInstallation.updateMany({
        where: { keyId: found.id, serverId: server.id, account: key.account },
        data: { actual: key.actual, method: 'ANSIBLE', lastJobId: job.id, lastVerifiedAt: new Date() },
      })
    }
  }

  await prisma.deployJob.update({
    where: { id: job.id },
    data: {
      status: body.ok ? 'SUCCEEDED' : 'FAILED',
      results: results as Prisma.InputJsonValue,
      error: body.error || null,
      finishedAt: new Date(),
    },
  })
}
