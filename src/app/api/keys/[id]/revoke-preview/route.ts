import { NextResponse } from 'next/server'
import { previewRevoke } from '@/lib/key-records'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const key = await prisma.sshKey.findUnique({ where: { id }, select: { id: true, status: true } })
  if (!key) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const preview = await previewRevoke(id)
  return NextResponse.json({ preview })
}
