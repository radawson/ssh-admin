import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { claimOneTime, secretDownloadHeaders } from '@/lib/authz'
import { decryptString } from '@/lib/crypto'
import { hashToken } from '@/lib/authz'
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
  const url = new URL(request.url)
  const token = url.searchParams.get('token') || ''
  const format = url.searchParams.get('format') || 'openssh'
  const tokenHash = hashToken(token)
  const existing = await prisma.oneTimeDownload.findUnique({ where: { id } })
  if (!claimOneTime(existing, id, tokenHash, new Date())) {
    return NextResponse.json({ error: 'download link is invalid or already used' }, { status: 410, headers: { 'Cache-Control': 'no-store' } })
  }
  const claimed = await prisma.oneTimeDownload.updateMany({
    where: { id, tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  })
  if (claimed.count !== 1) {
    return NextResponse.json({ error: 'download link is invalid or already used' }, { status: 410, headers: { 'Cache-Control': 'no-store' } })
  }
  const row = await prisma.oneTimeDownload.findUnique({ where: { id }, include: { key: { include: { user: true } } } })
  const key = row?.key
  if (!key?.encPrivateKey) return NextResponse.json({ error: 'private key is no longer stored' }, { status: 410 })
  const privateKey = decryptString(key.encPrivateKey)
  const passphrase = key.encPassphrase ? decryptString(key.encPassphrase) : null
  await prisma.sshKey.update({ where: { id: key.id }, data: { encPrivateKey: null, encPassphrase: null } })
  await audit({
    actorId: guard.session.user.id,
    action: 'key.one-time-download',
    entityType: 'SshKey',
    entityId: key.id,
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
  const body = format === 'public' ? key.publicKey + '\n' : privateKey
  const filename = format === 'public' ? `${key.user.username}.pub` : `${key.user.username}.key`
  return new NextResponse(body, { headers: { ...secretDownloadHeaders(filename), 'Content-Type': 'text/plain' } })
}
