import { NextResponse } from 'next/server'
import { clientIp } from '@/lib/audit'
import { audit } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { userCreateSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const users = await prisma.sshUser.findMany({
    orderBy: { username: 'asc' },
    include: { _count: { select: { keys: true, memberships: true, grants: true } } },
  })
  return NextResponse.json({ users })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(userCreateSchema, await readJson(request))
  if (!body.ok) return body.response
  const user = await prisma.sshUser.create({
    data: {
      username: body.data.username,
      displayName: body.data.displayName,
      email: body.data.email || null,
      unixUsername: body.data.unixUsername || null,
      source: 'MANUAL',
    },
  })
  await audit({ actorId: guard.session.user.id, action: 'user.create', entityType: 'SshUser', entityId: user.id, ip: clientIp(request), details: { username: user.username } })
  return NextResponse.json({ user }, { status: 201 })
}
