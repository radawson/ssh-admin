import { createHash, timingSafeEqual } from 'crypto'

export const RUNNER_SCOPES = ['claim', 'log', 'result', 'heartbeat'] as const
export type RunnerScope = (typeof RUNNER_SCOPES)[number]

export function runnerCan(scopes: string[], needed: RunnerScope): boolean {
  return scopes.includes('*') || scopes.includes(needed)
}

export function isBearer(header: string | null): boolean {
  return !!header && /^Bearer\s+\S+/.test(header)
}

export function adminRouteDecision(input: { hasSession: boolean; bearer: boolean }): 'ok' | 'reject' {
  if (input.bearer || !input.hasSession) return 'reject'
  return 'ok'
}

export function runnerRouteDecision(input: { bearer: boolean; scopes: string[]; need: RunnerScope }): 'ok' | 'reject' {
  if (!input.bearer || !runnerCan(input.scopes, input.need)) return 'reject'
  return 'ok'
}

export function authIsRecent(authTime: number | undefined, nowMs = Date.now(), maxAgeSeconds = 300): boolean {
  if (!authTime || !Number.isFinite(authTime)) return false
  return nowMs / 1000 - authTime <= maxAgeSeconds
}

export function revealMaxAge(raw = process.env.REVEAL_MAX_AUTH_AGE): number {
  const value = Number(raw || 300)
  return Number.isFinite(value) && value > 0 ? value : 300
}

export type DownloadClaim = { id: string; tokenHash: string; usedAt: Date | null; expiresAt: Date }

export function claimOneTime(row: DownloadClaim | null, id: string, tokenHash: string, now: Date): boolean {
  if (!row) return false
  if (row.id !== id || row.tokenHash !== tokenHash) return false
  if (row.usedAt) return false
  return row.expiresAt.getTime() > now.getTime()
}

export function secretDownloadHeaders(filename: string): Record<string, string> {
  const safe = filename.replace(/[^A-Za-z0-9._-]/g, '_')
  return {
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'Content-Disposition': `attachment; filename="${safe}"`,
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function secretEquals(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
