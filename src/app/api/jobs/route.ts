import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { parse, readJson } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { queueJob } from '@/lib/queue-job'
import { jobSchema } from '@/lib/schemas'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const jobs = await prisma.deployJob.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { claimedBy: { select: { name: true } }, createdBy: { select: { name: true } } },
  })
  return NextResponse.json({
    jobs: jobs.map((job) => ({ ...job, payload: undefined, log: job.log.slice(-4000) })),
  })
}

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(jobSchema, await readJson(request))
  if (!body.ok) return body.response
  try {
    const job = await queueJob({
      type: body.data.type,
      serverIds: body.data.serverIds,
      terminateSessions: body.data.terminateSessions !== false,
      createdById: guard.session.user.id,
    })
    await audit({
      actorId: guard.session.user.id,
      action: 'job.create',
      entityType: 'DeployJob',
      entityId: job.id,
      ip: clientIp(request),
      details: { type: job.type, servers: body.data.serverIds.length },
    })
    return NextResponse.json({ job }, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'could not queue job' }, { status: 400 })
  }
}
