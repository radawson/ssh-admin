import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireRunner } from '@/lib/runner-auth'

export async function POST(request: Request) {
  const runner = await requireRunner(request, 'heartbeat')
  if (!runner) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  await prisma.runner.update({ where: { id: runner.id }, data: { lastSeenAt: new Date() } })
  return NextResponse.json({ ok: true })
}
