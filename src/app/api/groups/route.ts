import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { groupCreateSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const groups = await prisma.group.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { members: true, grants: true } } },
  })
  return NextResponse.json({ groups })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(groupCreateSchema, await readJson(request))
  if (!body.ok) return body.response
  const group = await prisma.group.create({
    data: { name: body.data.name, description: body.data.description || null, source: 'MANUAL' },
  })
  await audit({ actorId: guard.session.user.id, action: 'group.create', entityType: 'Group', entityId: group.id, ip: clientIp(request), details: { name: group.name } })
  return NextResponse.json({ group }, { status: 201 })
}
