import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireRunner } from '@/lib/runner-auth'

export async function POST(request: Request) {
  const runner = await requireRunner(request, 'claim')
  if (!runner) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const job = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "DeployJob"
      WHERE "status" = 'QUEUED'
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    `
    if (!rows.length) return null
    return tx.deployJob.update({
      where: { id: rows[0].id },
      data: { status: 'CLAIMED', claimedById: runner.id, claimedAt: new Date() },
    })
  })
  await prisma.runner.update({ where: { id: runner.id }, data: { lastSeenAt: new Date() } })
  return NextResponse.json({ job })
}
