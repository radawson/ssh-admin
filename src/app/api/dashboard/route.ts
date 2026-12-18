import { NextResponse } from 'next/server'
import { expiringSoon } from '@/lib/expiry'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function GET(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const [users, groups, keys, servers, installs, accounts, auditLogs] = await Promise.all([
    prisma.sshUser.count(),
    prisma.group.count(),
    prisma.sshKey.findMany(),
    prisma.server.count(),
    prisma.keyInstallation.findMany({ include: { key: true, server: true }, take: 200 }),
    prisma.accountState.findMany({ include: { server: true } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { actor: { select: { name: true } } } }),
  ])
  const days = Number(process.env.EXPIRY_WARN_DAYS || 14)
  const pendingInstalls = installs.filter(
    (install) =>
      (install.desired === 'PRESENT' && install.actual !== 'INSTALLED') ||
      (install.desired === 'ABSENT' && install.actual !== 'REMOVED'),
  )
  const failed = installs.filter((install) => install.actual === 'FAILED')
  const pendingAccounts = accounts.filter(
    (account) =>
      (account.desired === 'PRESENT' && account.actual !== 'PRESENT') ||
      (account.desired === 'LOCKED' && account.actual !== 'LOCKED'),
  )
  return NextResponse.json({
    counts: { users, groups, keys: keys.length, servers, activeKeys: keys.filter((key) => key.status === 'ACTIVE').length },
    expiring: expiringSoon(keys, new Date(), days).map((key) => ({
      id: key.id,
      fingerprint: key.fingerprint,
      expiresAt: key.expiresAt,
    })),
    failed: failed.map((install) => ({ id: install.id, account: install.account, server: install.server.name, fingerprint: install.key.fingerprint })),
    pending: pendingInstalls.length + pendingAccounts.length,
    recentAudit: auditLogs,
  })
}
