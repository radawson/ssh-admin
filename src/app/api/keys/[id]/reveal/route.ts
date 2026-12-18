import { audit, clientIp } from '@/lib/audit'
import { decryptString } from '@/lib/crypto'
import { noStoreJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { guardAdmin, recentAuthError } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const recent = recentAuthError(guard.session)
  if (recent) return recent
  const { id } = await context.params
  const key = await prisma.sshKey.findUnique({ where: { id } })
  if (!key || !key.escrow || !key.encPrivateKey) return noStoreJson({ error: 'this key is not recoverable' }, 404)
  const privateKey = decryptString(key.encPrivateKey)
  const passphrase = key.encPassphrase ? decryptString(key.encPassphrase) : null
  await audit({
    actorId: guard.session.user.id,
    action: 'key.reveal',
    entityType: 'SshKey',
    entityId: id,
    ip: clientIp(request),
    severity: 'notice',
    details: { fingerprint: key.fingerprint },
  })
  return noStoreJson({ privateKey, passphrase })
}
