import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const job = await prisma.deployJob.findUnique({
    where: { id },
    include: { claimedBy: { select: { name: true } }, createdBy: { select: { name: true } } },
  })
  if (!job) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ job })
}
