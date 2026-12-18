import { audit, clientIp } from '@/lib/audit'
import { noStoreJson, parse, readJson } from '@/lib/http'
import { previewRevoke } from '@/lib/key-records'
import { prisma } from '@/lib/prisma'
import { queueJob } from '@/lib/queue-job'
import { reconcile } from '@/lib/reconcile'
import { revokeSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const body = parse(revokeSchema, await readJson(request))
  if (!body.ok) return body.response
  const key = await prisma.sshKey.findUnique({ where: { id } })
  if (!key) return noStoreJson({ error: 'not found' }, 404)
  if (key.status === 'REVOKED') return noStoreJson({ error: 'key is already revoked' }, 409)
  const preview = await previewRevoke(id)
  await prisma.sshKey.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } })
  if (body.data.emergencyLock) {
    for (const account of preview.personal) {
      await prisma.accountState.updateMany({
        where: { serverId: account.serverId, account: account.account },
        data: {
          forceLocked: true,
          forceLockedReason: `emergency revoke of ${key.fingerprint}`,
          forceLockedById: guard.session.user.id,
          forceLockedAt: new Date(),
        },
      })
    }
  }
  await reconcile()
  let jobId: string | null = null
  const willLock = preview.personal.some((account) => !account.remainsPresent)
  const shouldQueue = body.data.emergencyLock || (willLock && body.data.terminateSessions !== false)
  if (shouldQueue) {
    const serverIds = [...new Set(preview.personal.map((account) => account.serverId))]
    if (serverIds.length) {
      try {
        const job = await queueJob({
          type: 'APPLY',
          serverIds,
          terminateSessions: body.data.terminateSessions !== false,
          createdById: guard.session.user.id,
        })
        jobId = job.id
      } catch {
        jobId = null
      }
    }
  }
  await audit({
    actorId: guard.session.user.id,
    action: 'key.revoke',
    entityType: 'SshKey',
    entityId: id,
    ip: clientIp(request),
    severity: 'notice',
    details: { fingerprint: key.fingerprint, emergencyLock: !!body.data.emergencyLock, jobId },
  })
  return noStoreJson({ ok: true, preview, jobId })
}
