import { audit, clientIp } from '@/lib/audit'
import { noStoreJson, parse, publicKeyView, readJson } from '@/lib/http'
import { createGeneratedKey } from '@/lib/key-records'
import { reconcile } from '@/lib/reconcile'
import { keyGenerateSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(keyGenerateSchema, await readJson(request))
  if (!body.ok) return body.response
  if (body.data.passphrase && /[\r\n\0]/.test(body.data.passphrase)) {
    return noStoreJson({ error: 'passphrase cannot contain newlines' }, 400)
  }
  try {
    const created = await createGeneratedKey({
      sshUserId: body.data.sshUserId,
      comment: body.data.comment,
      passphrase: body.data.passphrase,
      escrow: body.data.escrow !== false,
      expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
      createdById: guard.session.user.id,
    })
    await reconcile()
    await audit({
      actorId: guard.session.user.id,
      action: 'key.generate',
      entityType: 'SshKey',
      entityId: created.key.id,
      ip: clientIp(request),
      details: { fingerprint: created.key.fingerprint, escrow: created.key.escrow, userId: created.key.sshUserId },
    })
    return noStoreJson({ key: publicKeyView(created.key), oneTime: created.oneTime }, 201)
  } catch (error) {
    return noStoreJson({ error: error instanceof Error ? error.message : 'key generation failed' }, 400)
  }
}
