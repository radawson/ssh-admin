import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const url = new URL(request.url)
  const action = url.searchParams.get('action') || undefined
  const entityType = url.searchParams.get('entityType') || undefined
  const logs = await prisma.auditLog.findMany({
    where: { action: action ? { contains: action } : undefined, entityType },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { actor: { select: { name: true, email: true } } },
  })
  return NextResponse.json({ logs })
}
