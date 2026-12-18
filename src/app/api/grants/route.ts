import { NextResponse } from 'next/server'
import { grantBlockReason } from '@/lib/access'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { protectedAccountSet, unixUsernameError } from '@/lib/protected-accounts'
import { reconcile } from '@/lib/reconcile'
import { grantSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const grants = await prisma.accessGrant.findMany({
    orderBy: { createdAt: 'desc' },
    include: { user: true, group: true, server: true },
  })
  return NextResponse.json({ grants })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(grantSchema, await readJson(request))
  if (!body.ok) return body.response
  const protectedAccounts = protectedAccountSet()
  const remoteUser = body.data.remoteUser || null
  if (body.data.accountMode === 'SHARED' && remoteUser) {
    const error = unixUsernameError(remoteUser, protectedAccounts)
    if (error) return NextResponse.json({ error }, { status: 400 })
  }
  let unixUsername: string | null = null
  if (body.data.sshUserId && body.data.accountMode === 'PERSONAL') {
    const user = await prisma.sshUser.findUnique({ where: { id: body.data.sshUserId } })
    if (!user) return NextResponse.json({ error: 'user not found' }, { status: 404 })
    unixUsername = user.unixUsername
  }
  if (body.data.accountMode === 'PERSONAL' && body.data.sshUserId) {
    const reason = grantBlockReason({
      accountMode: 'PERSONAL',
      remoteUser,
      unixUsername,
      protectedAccounts,
    })
    if (reason) return NextResponse.json({ error: reason }, { status: 400 })
  }
  if (body.data.accountMode === 'SHARED') {
    const reason = grantBlockReason({ accountMode: 'SHARED', remoteUser, protectedAccounts })
    if (reason) return NextResponse.json({ error: reason }, { status: 400 })
  }
  const grant = await prisma.accessGrant.create({
    data: {
      sshUserId: body.data.sshUserId || null,
      groupId: body.data.groupId || null,
      serverId: body.data.serverId || null,
      tag: body.data.tag || null,
      accountMode: body.data.accountMode,
      remoteUser: body.data.accountMode === 'SHARED' ? remoteUser : null,
    },
  })
  await reconcile()
  await audit({
    actorId: guard.session.user.id,
    action: 'grant.create',
    entityType: 'AccessGrant',
    entityId: grant.id,
    ip: clientIp(request),
    details: { accountMode: grant.accountMode, remoteUser: grant.remoteUser, tag: grant.tag },
  })
  return NextResponse.json({ grant }, { status: 201 })
}
