import { NextResponse } from 'next/server'
import { revealMaxAge } from '@/lib/authz'
import { KEK_VERSION, resolveKekMaterial } from '@/lib/crypto'
import { protectedAccountSet } from '@/lib/protected-accounts'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  let kek: { source: string; version: number } | { source: 'missing'; version: number; error: string }
  try {
    const material = resolveKekMaterial()
    kek = { source: material.source, version: material.version }
  } catch (error) {
    kek = { source: 'missing', version: KEK_VERSION, error: error instanceof Error ? error.message : 'KEK unavailable' }
  }
  const runners = await prisma.runner.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, lastSeenAt: true, revokedAt: true },
  })
  return NextResponse.json({
    protectedAccounts: [...protectedAccountSet()].sort(),
    revealMaxAuthAge: revealMaxAge(),
    kek,
    runners,
    autoDeployOnExpiry: process.env.AUTO_DEPLOY_ON_EXPIRY === 'true',
    sshCa: 'phase 2',
  })
}
