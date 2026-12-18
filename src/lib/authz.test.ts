import { adminRouteDecision, authIsRecent, claimOneTime, runnerRouteDecision, secretDownloadHeaders } from './authz'

describe('route authorization', () => {
  it('rejects runner tokens on admin routes and sessions on runner routes', () => {
    expect(adminRouteDecision({ hasSession: true, bearer: true })).toBe('reject')
    expect(adminRouteDecision({ hasSession: false, bearer: false })).toBe('reject')
    expect(adminRouteDecision({ hasSession: true, bearer: false })).toBe('ok')
    expect(runnerRouteDecision({ bearer: true, scopes: ['claim'], need: 'claim' })).toBe('ok')
    expect(runnerRouteDecision({ bearer: true, scopes: ['claim'], need: 'result' })).toBe('reject')
    expect(runnerRouteDecision({ bearer: false, scopes: ['*'], need: 'claim' })).toBe('reject')
  })

  it('requires a recent sign-in', () => {
    const now = 1_700_000_000_000
    expect(authIsRecent(now / 1000 - 10, now, 300)).toBe(true)
    expect(authIsRecent(now / 1000 - 301, now, 300)).toBe(false)
    expect(authIsRecent(undefined, now, 300)).toBe(false)
  })

  it('sends no-store on secret downloads and consumes a one-time link only once', () => {
    expect(secretDownloadHeaders('user key.ppk')['Cache-Control']).toBe('no-store')
    expect(secretDownloadHeaders('user key.ppk')['Content-Disposition']).toContain('attachment')
    const row = { id: 'd1', tokenHash: 'abc', usedAt: null, expiresAt: new Date('2026-12-18T12:15:00Z') }
    const now = new Date('2026-12-18T12:01:00Z')
    expect(claimOneTime(row, 'd1', 'abc', now)).toBe(true)
    expect(claimOneTime({ ...row, usedAt: now }, 'd1', 'abc', now)).toBe(false)
    expect(claimOneTime(row, 'd1', 'nope', now)).toBe(false)
    expect(claimOneTime(row, 'd1', 'abc', new Date('2026-12-18T12:20:00Z'))).toBe(false)
  })
})
