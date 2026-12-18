import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { reconcile } from '@/lib/reconcile'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function DELETE(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const grant = await prisma.accessGrant.findUnique({ where: { id } })
  if (!grant) return NextResponse.json({ error: 'not found' }, { status: 404 })
  await prisma.accessGrant.delete({ where: { id } })
  await reconcile()
  await audit({ actorId: guard.session.user.id, action: 'grant.delete', entityType: 'AccessGrant', entityId: id, ip: clientIp(request), details: { accountMode: grant.accountMode } })
  return NextResponse.json({ ok: true })
}
