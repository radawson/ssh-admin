import { computeDesired, grantBlockReason } from './access'

const now = new Date('2026-06-01T00:00:00Z')
const server = { id: 's1', name: 'web01', tags: ['edge'], enabled: true }
const user = { id: 'u1', unixUsername: 'jdoe', enabled: true }
const key = { id: 'k1', sshUserId: 'u1', publicKey: 'ssh-ed25519 AAAA one', status: 'ACTIVE' as const, expiresAt: null }
const second = { id: 'k2', sshUserId: 'u1', publicKey: 'ssh-ed25519 AAAA two', status: 'ACTIVE' as const, expiresAt: null }

function run(overrides: Partial<Parameters<typeof computeDesired>[0]> = {}) {
  return computeDesired({
    now,
    users: [user],
    keys: [key],
    members: [],
    grants: [],
    servers: [server],
    existingAccounts: [],
    existingInstalls: [],
    ...overrides,
  })
}

describe('effective access', () => {
  it('installs a personal key and creates the account', () => {
    const desired = run({
      grants: [{ sshUserId: 'u1', serverId: 's1', accountMode: 'PERSONAL' }],
    })
    expect(desired.accounts).toEqual([{ serverId: 's1', account: 'jdoe', desired: 'PRESENT' }])
    expect(desired.installations).toEqual([
      { keyId: 'k1', serverId: 's1', account: 'jdoe', mode: 'personal', desired: 'PRESENT' },
    ])
  })

  it('locks the account and removes the key when the last grant is removed', () => {
    const desired = run({
      grants: [],
      existingAccounts: [{ serverId: 's1', account: 'jdoe', forceLocked: false }],
      existingInstalls: [{ keyId: 'k1', serverId: 's1', account: 'jdoe' }],
    })
    expect(desired.accounts[0].desired).toBe('LOCKED')
    expect(desired.installations[0].desired).toBe('ABSENT')
  })

  it('locks a user removed from a group', () => {
    const desired = run({
      users: [user, { id: 'u2', unixUsername: 'ada', enabled: true }],
      keys: [key, { ...key, id: 'k2', sshUserId: 'u2', publicKey: 'ssh-ed25519 AAAA ada' }],
      members: [{ groupId: 'g1', sshUserId: 'u2' }],
      grants: [{ groupId: 'g1', serverId: 's1', accountMode: 'PERSONAL' }],
      existingAccounts: [
        { serverId: 's1', account: 'jdoe', forceLocked: false },
        { serverId: 's1', account: 'ada', forceLocked: false },
      ],
      existingInstalls: [
        { keyId: 'k1', serverId: 's1', account: 'jdoe' },
        { keyId: 'k2', serverId: 's1', account: 'ada' },
      ],
    })
    const jdoe = desired.accounts.find((account) => account.account === 'jdoe')
    const ada = desired.accounts.find((account) => account.account === 'ada')
    expect(jdoe?.desired).toBe('LOCKED')
    expect(ada?.desired).toBe('PRESENT')
    expect(desired.installations.find((item) => item.keyId === 'k1')?.desired).toBe('ABSENT')
    expect(desired.installations.find((item) => item.keyId === 'k2')?.desired).toBe('PRESENT')
  })

  it('keeps a force-locked account locked while grants remain', () => {
    const desired = run({
      grants: [{ sshUserId: 'u1', serverId: 's1', accountMode: 'PERSONAL' }],
      existingAccounts: [{ serverId: 's1', account: 'jdoe', forceLocked: true }],
      existingInstalls: [{ keyId: 'k1', serverId: 's1', account: 'jdoe' }],
    })
    expect(desired.accounts[0].desired).toBe('LOCKED')
    expect(desired.installations[0].desired).toBe('ABSENT')
  })

  it('refuses a personal grant for a user with no unix username', () => {
    expect(
      grantBlockReason({
        accountMode: 'PERSONAL',
        unixUsername: null,
        protectedAccounts: new Set(['root']),
      }),
    ).toMatch(/no unix username/)
    const desired = run({
      users: [{ id: 'u1', unixUsername: null, enabled: true }],
      grants: [{ sshUserId: 'u1', serverId: 's1', accountMode: 'PERSONAL' }],
    })
    expect(desired.accounts).toEqual([])
  })

  it('installs a shared key without creating an account, including users with no unix name', () => {
    const desired = run({
      users: [{ id: 'u1', unixUsername: null, enabled: true }],
      grants: [{ sshUserId: 'u1', serverId: 's1', accountMode: 'SHARED', remoteUser: 'deploy' }],
    })
    expect(desired.accounts).toEqual([])
    expect(desired.installations[0]).toMatchObject({ account: 'deploy', mode: 'shared', desired: 'PRESENT' })
  })

  it('leaves the account present when one of two keys is revoked', () => {
    const desired = run({
      keys: [key, { ...second, status: 'REVOKED' }],
      grants: [{ sshUserId: 'u1', serverId: 's1', accountMode: 'PERSONAL' }],
      existingInstalls: [
        { keyId: 'k1', serverId: 's1', account: 'jdoe' },
        { keyId: 'k2', serverId: 's1', account: 'jdoe' },
      ],
    })
    expect(desired.accounts[0].desired).toBe('PRESENT')
    expect(desired.installations.find((item) => item.keyId === 'k2')?.desired).toBe('ABSENT')
    expect(desired.installations.find((item) => item.keyId === 'k1')?.desired).toBe('PRESENT')
  })
})
