import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireRunner } from '@/lib/runner-auth'

type Context = { params: Promise<{ id: string }> }
const MAX_LOG = 500_000

export async function POST(request: Request, context: Context) {
  const runner = await requireRunner(request, 'log')
  if (!runner) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { chunk?: string } | null
  const chunk = typeof body?.chunk === 'string' ? body.chunk.slice(0, 64_000) : ''
  const job = await prisma.deployJob.findUnique({ where: { id } })
  if (!job || job.claimedById !== runner.id) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (job.status !== 'CLAIMED' && job.status !== 'RUNNING') return NextResponse.json({ error: 'job is not running' }, { status: 409 })
  const log = (job.log + chunk).slice(-MAX_LOG)
  await prisma.deployJob.update({
    where: { id },
    data: { log, status: 'RUNNING', startedAt: job.startedAt ?? new Date() },
  })
  return NextResponse.json({ ok: true })
}
