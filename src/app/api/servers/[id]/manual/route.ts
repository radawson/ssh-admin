import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const server = await prisma.server.findUnique({ where: { id }, include: { accounts: true, installations: true } })
  if (!server) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const now = new Date()
  for (const account of server.accounts) {
    await prisma.accountState.update({
      where: { id: account.id },
      data: { actual: account.desired === 'PRESENT' ? 'PRESENT' : 'LOCKED' },
    })
  }
  for (const install of server.installations) {
    await prisma.keyInstallation.update({
      where: { id: install.id },
      data: {
        actual: install.desired === 'PRESENT' ? 'INSTALLED' : 'REMOVED',
        method: 'MANUAL',
        lastVerifiedAt: now,
      },
    })
  }
  await audit({ actorId: guard.session.user.id, action: 'server.manual', entityType: 'Server', entityId: id, ip: clientIp(request), details: { name: server.name } })
  return NextResponse.json({ ok: true })
}
