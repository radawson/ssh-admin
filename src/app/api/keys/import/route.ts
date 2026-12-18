import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, publicKeyView, readJson } from '@/lib/http'
import { createImportedKey } from '@/lib/key-records'
import { reconcile } from '@/lib/reconcile'
import { keyImportSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(keyImportSchema, await readJson(request))
  if (!body.ok) return body.response
  try {
    const key = await createImportedKey({
      sshUserId: body.data.sshUserId,
      publicKey: body.data.publicKey,
      comment: body.data.comment,
      expiresAt: body.data.expiresAt ? new Date(body.data.expiresAt) : null,
      createdById: guard.session.user.id,
    })
    await reconcile()
    await audit({ actorId: guard.session.user.id, action: 'key.import', entityType: 'SshKey', entityId: key.id, ip: clientIp(request), details: { fingerprint: key.fingerprint } })
    return NextResponse.json({ key: publicKeyView(key) }, { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'import failed'
    const status = message.includes('Unique constraint') || message.includes('fingerprint') ? 409 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
