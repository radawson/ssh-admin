import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, publicKeyView, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { userPatchSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const user = await prisma.sshUser.findUnique({
    where: { id },
    include: {
      keys: { orderBy: { createdAt: 'desc' } },
      memberships: { include: { group: true } },
      grants: { include: { server: true, group: true } },
    },
  })
  if (!user) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({
    user: { ...user, keys: user.keys.map(publicKeyView) },
  })
}

export async function PATCH(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const body = parse(userPatchSchema, await readJson(request))
  if (!body.ok) return body.response
  const existing = await prisma.sshUser.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const user = await prisma.sshUser.update({
    where: { id },
    data: {
      displayName: body.data.displayName,
      email: body.data.email === '' ? null : body.data.email,
      unixUsername: body.data.unixUsername === '' ? null : body.data.unixUsername,
      enabled: existing.source === 'KEYCLOAK' ? undefined : body.data.enabled,
    },
  })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'user.update', entityType: 'SshUser', entityId: id, ip: clientIp(request), details: { unixUsername: user.unixUsername, enabled: user.enabled } })
  return NextResponse.json({ user })
}

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const existing = await prisma.sshUser.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (existing.source === 'KEYCLOAK') {
    return NextResponse.json({ error: 'Keycloak users are removed by disabling them in Keycloak' }, { status: 409 })
  }
  await prisma.sshUser.delete({ where: { id } })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'user.delete', entityType: 'SshUser', entityId: id, ip: clientIp(request), details: { username: existing.username } })
  return NextResponse.json({ ok: true })
}
