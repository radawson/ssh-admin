import { NextResponse } from 'next/server'
import { Prisma } from '@/generated/prisma/client'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const server = await prisma.server.findUnique({ where: { id } })
  if (!server) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const pending = Array.isArray(server.pendingHostKeys) ? (server.pendingHostKeys as string[]) : []
  if (!pending.length) return NextResponse.json({ error: 'no scanned host keys to approve' }, { status: 400 })
  const updated = await prisma.server.update({
    where: { id },
    data: { hostKeys: pending, hostKeyStatus: 'APPROVED', pendingHostKeys: Prisma.DbNull },
  })
  await audit({
    actorId: guard.session.user.id,
    action: 'hostkey.approve',
    entityType: 'Server',
    entityId: id,
    ip: clientIp(request),
    severity: 'notice',
    details: { name: server.name, count: pending.length },
  })
  return NextResponse.json({ server: updated })
}
