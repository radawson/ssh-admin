import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const runner = await prisma.runner.update({ where: { id }, data: { revokedAt: new Date() } })
  await audit({ actorId: guard.session.user.id, action: 'runner.revoke', entityType: 'Runner', entityId: id, ip: clientIp(request), details: { name: runner.name } })
  return NextResponse.json({ ok: true })
}
