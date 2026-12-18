import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { serverSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const servers = await prisma.server.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { grants: true, accounts: true, installations: true } } },
  })
  return NextResponse.json({ servers })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(serverSchema, await readJson(request))
  if (!body.ok) return body.response
  const server = await prisma.server.create({
    data: {
      name: body.data.name,
      address: body.data.address,
      port: body.data.port ?? 22,
      tags: body.data.tags ?? [],
      enabled: body.data.enabled ?? true,
      source: 'MANUAL',
    },
  })
  await audit({ actorId: guard.session.user.id, action: 'server.create', entityType: 'Server', entityId: server.id, ip: clientIp(request), details: { name: server.name } })
  return NextResponse.json({ server }, { status: 201 })
}
