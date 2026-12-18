import { NextResponse } from 'next/server'
import { applyJobResult } from '@/lib/apply-results'
import { prisma } from '@/lib/prisma'
import { requireRunner } from '@/lib/runner-auth'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const runner = await requireRunner(request, 'result')
  if (!runner) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { id } = await context.params
  const job = await prisma.deployJob.findUnique({ where: { id } })
  if (!job || job.claimedById !== runner.id) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (job.status === 'SUCCEEDED' || job.status === 'FAILED') return NextResponse.json({ error: 'job is already finished' }, { status: 409 })
  const body = (await request.json().catch(() => null)) as { ok?: boolean; error?: string | null; results?: unknown } | null
  if (!body || typeof body.ok !== 'boolean') return NextResponse.json({ error: 'ok is required' }, { status: 400 })
  await applyJobResult(
    { id: job.id, type: job.type, payload: job.payload },
    { ok: body.ok, error: body.error, results: body.results },
  )
  await prisma.runner.update({ where: { id: runner.id }, data: { lastSeenAt: new Date() } })
  return NextResponse.json({ ok: true })
}
