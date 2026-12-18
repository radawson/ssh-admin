import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const account = await prisma.accountState.findUnique({ where: { id } })
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  await prisma.accountState.update({
    where: { id },
    data: { forceLocked: false, forceLockedReason: null, forceLockedById: null, forceLockedAt: null },
  })
  await reconcile()
  await audit({
    actorId: guard.session.user.id,
    action: 'account.unlock',
    entityType: 'AccountState',
    entityId: id,
    ip: clientIp(request),
    details: { account: account.account, serverId: account.serverId },
  })
  return NextResponse.json({ ok: true })
}
