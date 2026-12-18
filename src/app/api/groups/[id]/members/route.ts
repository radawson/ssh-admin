import { NextResponse } from 'next/server'
import { z } from 'zod'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const body = parse(z.object({ sshUserId: z.string().uuid() }), await readJson(request))
  if (!body.ok) return body.response
  const group = await prisma.group.findUnique({ where: { id } })
  if (!group) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (group.source === 'KEYCLOAK') return NextResponse.json({ error: 'Keycloak group membership is read-only' }, { status: 409 })
  await prisma.groupMember.create({ data: { groupId: id, sshUserId: body.data.sshUserId } })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'group.member.add', entityType: 'Group', entityId: id, ip: clientIp(request), details: { sshUserId: body.data.sshUserId } })
  return NextResponse.json({ ok: true }, { status: 201 })
}
