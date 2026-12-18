import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const runs = await prisma.syncRun.findMany({ orderBy: { startedAt: 'desc' }, take: 40 })
  return NextResponse.json({ runs })
}
