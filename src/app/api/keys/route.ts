import { NextResponse } from 'next/server'
import { publicKeyView } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const keys = await prisma.sshKey.findMany({
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { id: true, username: true, displayName: true, unixUsername: true } } },
  })
  return NextResponse.json({ keys: keys.map(publicKeyView) })
}
