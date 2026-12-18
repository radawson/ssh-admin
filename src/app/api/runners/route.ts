import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { RUNNER_SCOPES, hashToken } from '@/lib/authz'
import { noStoreJson, parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { runnerSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const runners = await prisma.runner.findMany({
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, scopes: true, lastSeenAt: true, createdAt: true, revokedAt: true },
  })
  return NextResponse.json({ runners })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(runnerSchema, await readJson(request))
  if (!body.ok) return body.response
  const token = `sa_${randomBytes(32).toString('base64url')}`
  const runner = await prisma.runner.create({
    data: { name: body.data.name, tokenHash: hashToken(token), scopes: [...RUNNER_SCOPES] },
  })
  await audit({ actorId: guard.session.user.id, action: 'runner.create', entityType: 'Runner', entityId: runner.id, ip: clientIp(request), details: { name: runner.name } })
  return noStoreJson({ runner: { id: runner.id, name: runner.name }, token }, 201)
}
