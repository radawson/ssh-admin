import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const group = await prisma.group.findUnique({
    where: { id },
    include: {
      members: { include: { user: true } },
      grants: { include: { server: true, user: true } },
    },
  })
  if (!group) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ group })
}

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const group = await prisma.group.findUnique({ where: { id } })
  if (!group) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (group.source === 'KEYCLOAK') return NextResponse.json({ error: 'Keycloak groups are read-only' }, { status: 409 })
  await prisma.group.delete({ where: { id } })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'group.delete', entityType: 'Group', entityId: id, ip: clientIp(request), details: { name: group.name } })
  return NextResponse.json({ ok: true })
}
