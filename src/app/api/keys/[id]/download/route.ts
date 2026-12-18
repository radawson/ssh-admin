import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { secretDownloadHeaders } from '@/lib/authz'
import { decryptString } from '@/lib/crypto'
import { toPpk } from '@/lib/puttygen'
import { prisma } from '@/lib/prisma'
import { guardAdmin, recentAuthError } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const recent = recentAuthError(guard.session)
  if (recent) return recent
  const { id } = await context.params
  const format = new URL(request.url).searchParams.get('format') || 'openssh'
  const key = await prisma.sshKey.findUnique({ where: { id }, include: { user: true } })
  if (!key) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (format === 'public') {
    return new NextResponse(key.publicKey + '\n', {
      headers: { ...secretDownloadHeaders(`${key.user.username}.pub`), 'Content-Type': 'text/plain' },
    })
  }
  if (!key.escrow || !key.encPrivateKey) return NextResponse.json({ error: 'this key is not recoverable' }, { status: 404 })
  const privateKey = decryptString(key.encPrivateKey)
  const passphrase = key.encPassphrase ? decryptString(key.encPassphrase) : null
  await audit({
    actorId: guard.session.user.id,
    action: 'key.download',
    entityType: 'SshKey',
    entityId: id,
    ip: clientIp(request),
    severity: 'notice',
    details: { fingerprint: key.fingerprint, format },
  })
  if (format === 'ppk') {
    const ppk = await toPpk(privateKey, passphrase)
    return new NextResponse(new Uint8Array(ppk), {
      headers: { ...secretDownloadHeaders(`${key.user.username}.ppk`), 'Content-Type': 'application/octet-stream' },
    })
  }
  return new NextResponse(privateKey, {
    headers: { ...secretDownloadHeaders(`${key.user.username}.key`), 'Content-Type': 'text/plain' },
  })
}
