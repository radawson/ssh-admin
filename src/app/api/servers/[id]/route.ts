import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { serverSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const server = await prisma.server.findUnique({
    where: { id },
    include: {
      grants: { include: { user: true, group: true } },
      accounts: { orderBy: { account: 'asc' } },
      installations: { include: { key: { select: { id: true, fingerprint: true, comment: true, publicKey: true, status: true, sshUserId: true } } } },
    },
  })
  if (!server) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ server })
}

export async function PATCH(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const existing = await prisma.server.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const body = parse(serverSchema.partial(), await readJson(request))
  if (!body.ok) return body.response
  const server = await prisma.server.update({
    where: { id },
    data: {
      name: existing.source === 'NETBOX' ? undefined : body.data.name,
      address: existing.source === 'NETBOX' ? undefined : body.data.address,
      port: body.data.port,
      tags: body.data.tags,
      enabled: existing.source === 'NETBOX' ? undefined : body.data.enabled,
    },
  })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'server.update', entityType: 'Server', entityId: id, ip: clientIp(request), details: { name: server.name, enabled: server.enabled } })
  return NextResponse.json({ server })
}

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const existing = await prisma.server.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (existing.source === 'NETBOX') return NextResponse.json({ error: 'NetBox servers are disabled by the sync, not deleted here' }, { status: 409 })
  await prisma.server.delete({ where: { id } })
  await audit({ actorId: guard.session.user.id, action: 'server.delete', entityType: 'Server', entityId: id, ip: clientIp(request), details: { name: existing.name } })
  return NextResponse.json({ ok: true })
}
