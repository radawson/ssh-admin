import { NextResponse } from 'next/server'
import { publicKeyView } from '@/lib/http'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const key = await prisma.sshKey.findUnique({
    where: { id },
    include: {
      user: true,
      installations: { include: { server: true } },
      downloads: { select: { id: true, expiresAt: true, usedAt: true, createdAt: true } },
    },
  })
  if (!key) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ key: { ...publicKeyView(key), installations: key.installations, downloads: key.downloads, user: key.user } })
}
