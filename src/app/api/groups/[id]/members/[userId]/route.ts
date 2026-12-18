import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string; userId: string }> }

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id, userId } = await context.params
  const group = await prisma.group.findUnique({ where: { id } })
  if (!group) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (group.source === 'KEYCLOAK') return NextResponse.json({ error: 'Keycloak group membership is read-only' }, { status: 409 })
  await prisma.groupMember.delete({ where: { groupId_sshUserId: { groupId: id, sshUserId: userId } } })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'group.member.remove', entityType: 'Group', entityId: id, ip: clientIp(request), details: { sshUserId: userId } })
  return NextResponse.json({ ok: true })
}
