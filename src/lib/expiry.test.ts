import { expiringSoon, planExpiry } from './expiry'

describe('expiry sweep', () => {
  const now = new Date('2026-06-15T00:00:00Z')

  it('marks only active keys whose date has passed', () => {
    const plan = planExpiry(
      [
        { id: 'old', status: 'ACTIVE', expiresAt: new Date('2026-06-01T00:00:00Z') },
        { id: 'future', status: 'ACTIVE', expiresAt: new Date('2026-07-01T00:00:00Z') },
        { id: 'revoked', status: 'REVOKED', expiresAt: new Date('2026-01-01T00:00:00Z') },
        { id: 'open', status: 'ACTIVE', expiresAt: null },
      ],
      now,
    )
    expect(plan.expireIds).toEqual(['old'])
  })

  it('warns inside the window', () => {
    const soon = expiringSoon(
      [{ id: 'soon', status: 'ACTIVE', expiresAt: new Date('2026-06-20T00:00:00Z'), fingerprint: 'SHA256:x' }],
      now,
      14,
    )
    expect(soon.map((key) => key.id)).toEqual(['soon'])
  })
})
