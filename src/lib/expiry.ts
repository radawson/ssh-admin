export type ExpiryKey = {
  id: string
  status: string
  expiresAt: Date | null
  fingerprint?: string
  comment?: string
}

export function planExpiry(keys: ExpiryKey[], now: Date): { expireIds: string[] } {
  return {
    expireIds: keys
      .filter((key) => key.status === 'ACTIVE' && key.expiresAt && key.expiresAt.getTime() <= now.getTime())
      .map((key) => key.id),
  }
}

export function expiringSoon(keys: ExpiryKey[], now: Date, days: number): ExpiryKey[] {
  const until = now.getTime() + days * 24 * 60 * 60 * 1000
  return keys.filter(
    (key) =>
      key.status === 'ACTIVE' &&
      key.expiresAt &&
      key.expiresAt.getTime() > now.getTime() &&
      key.expiresAt.getTime() <= until,
  )
}
