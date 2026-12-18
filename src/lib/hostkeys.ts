import crypto from 'crypto'

export function fingerprintLine(line: string): string {
  const parts = line.trim().split(/\s+/)
  const body = parts[1]
  if (!body) throw new Error('host key line has no key material')
  const hash = crypto.createHash('sha256').update(Buffer.from(body, 'base64')).digest('base64').replace(/=+$/, '')
  return `SHA256:${hash}`
}

export function sameKeySet(left: string[], right: string[]): boolean {
  const a = new Set(left.map(fingerprintLine))
  const b = new Set(right.map(fingerprintLine))
  if (a.size !== b.size) return false
  for (const item of a) if (!b.has(item)) return false
  return true
}

export function hostKeyDecision(approved: string[] | null, scanned: string[]): 'PENDING' | 'APPROVED' | 'MISMATCH' {
  if (!approved || approved.length === 0) return 'PENDING'
  return sameKeySet(approved, scanned) ? 'APPROVED' : 'MISMATCH'
}
