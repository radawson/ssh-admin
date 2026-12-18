import { buildApplyPayload, buildScanPayload, interpretResults } from './jobs'
import { validateContract } from './runner-policy.cjs'

const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINvnouD5CazPdIbCTch8XI0uAqq7VRikmp+cnfLxa9vn molecule'

describe('payload builder', () => {
  it('includes address, port, and per-account session flags', () => {
    const payload = buildApplyPayload({
      servers: [{ id: 's1', name: 'web01', address: '192.0.2.10', port: 22, hostKeys: [key], enabled: true }],
      accounts: [{ serverId: 's1', account: 'jdoe', desired: 'LOCKED' }],
      installations: [
        { serverId: 's1', account: 'jdoe', desired: 'ABSENT', publicKey: key },
        { serverId: 's1', account: 'deploy', desired: 'PRESENT', publicKey: key },
      ],
      serverIds: ['s1'],
      terminateSessions: true,
    })
    expect(validateContract(payload)).toEqual([])
    const host = payload.hosts.web01 as {
      address: string
      accounts: { name: string; mode: string; terminate_sessions: boolean }[]
    }
    expect(host.address).toBe('192.0.2.10')
    const personal = host.accounts.find((account) => account.name === 'jdoe')
    const shared = host.accounts.find((account) => account.name === 'deploy')
    expect(personal).toMatchObject({ mode: 'personal', terminate_sessions: true })
    expect(shared).toMatchObject({ mode: 'shared', terminate_sessions: false })
    expect(validateContract(buildScanPayload([{ name: 'web01', address: '192.0.2.10', port: 22 }]))).toEqual([])
  })

  it('does not update actual state for a dry run', () => {
    const payload = buildApplyPayload({
      servers: [{ id: 's1', name: 'web01', address: '192.0.2.10', port: 22, hostKeys: [], enabled: true }],
      accounts: [{ serverId: 's1', account: 'jdoe', desired: 'PRESENT' }],
      installations: [],
      serverIds: ['s1'],
      terminateSessions: false,
    })
    const interpreted = interpretResults({ jobType: 'CHECK', payload, results: { records: [] }, ok: true })
    expect(interpreted.updateActual).toBe(false)
  })
})

describe('interpretResults', () => {
  const basePayload = {
    hosts: {
      web01: { accounts: [{ name: 'jdoe', mode: 'personal' as const, state: 'present' as const, terminate_sessions: false, keys_present: [key], keys_absent: [] }] },
      web02: { accounts: [{ name: 'alice', mode: 'personal' as const, state: 'present' as const, terminate_sessions: false, keys_present: [key], keys_absent: [] }] },
      web03: { accounts: [{ name: 'bob', mode: 'personal' as const, state: 'present' as const, terminate_sessions: false, keys_present: [key], keys_absent: [] }] },
    },
  }

  it('marks only hosts with failures as failed when partial failure occurs', () => {
    const result = interpretResults({
      jobType: 'APPLY',
      payload: basePayload,
      results: {
        records: [{ host: 'web01', ok: false, task: 'Create personal accounts' }],
        stats: {
          web01: { ok: 0, changed: 0, failures: 1, skipped: 0, unreachable: 0 },
          web02: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
          web03: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
        },
      },
      ok: false,
    })

    const web01Account = result.accounts.find((a) => a.serverName === 'web01')
    const web02Account = result.accounts.find((a) => a.serverName === 'web02')
    const web03Account = result.accounts.find((a) => a.serverName === 'web03')

    expect(web01Account?.actual).toBe('FAILED')
    expect(web02Account?.actual).toBe('PRESENT')
    expect(web03Account?.actual).toBe('PRESENT')
  })

  it('marks unreachable hosts as failed without poisoning other hosts', () => {
    const result = interpretResults({
      jobType: 'APPLY',
      payload: basePayload,
      results: {
        records: [{ host: 'web02', ok: false, unreachable: true }],
        stats: {
          web01: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
          web02: { ok: 0, changed: 0, failures: 0, skipped: 0, unreachable: 1 },
          web03: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
        },
      },
      ok: false,
    })

    const web01Account = result.accounts.find((a) => a.serverName === 'web01')
    const web02Account = result.accounts.find((a) => a.serverName === 'web02')
    const web03Account = result.accounts.find((a) => a.serverName === 'web03')

    expect(web01Account?.actual).toBe('PRESENT')
    expect(web02Account?.actual).toBe('FAILED')
    expect(web03Account?.actual).toBe('PRESENT')
  })

  it('marks all hosts as failed when playbook aborts before reaching any host', () => {
    const result = interpretResults({
      jobType: 'APPLY',
      payload: basePayload,
      results: { records: [] },
      ok: false,
    })

    expect(result.accounts.every((a) => a.actual === 'FAILED')).toBe(true)
    expect(result.keys.every((k) => k.actual === 'FAILED')).toBe(true)
  })

  it('uses stats to detect failed hosts even without explicit failure records', () => {
    const result = interpretResults({
      jobType: 'APPLY',
      payload: basePayload,
      results: {
        records: [],
        stats: {
          web01: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
          web02: { ok: 0, changed: 0, failures: 1, skipped: 0, unreachable: 0 },
          web03: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
        },
      },
      ok: false,
    })

    const web01Account = result.accounts.find((a) => a.serverName === 'web01')
    const web02Account = result.accounts.find((a) => a.serverName === 'web02')
    const web03Account = result.accounts.find((a) => a.serverName === 'web03')

    expect(web01Account?.actual).toBe('PRESENT')
    expect(web02Account?.actual).toBe('FAILED')
    expect(web03Account?.actual).toBe('PRESENT')
  })

  it('marks all successful when ok is true', () => {
    const result = interpretResults({
      jobType: 'APPLY',
      payload: basePayload,
      results: {
        records: [],
        stats: {
          web01: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
          web02: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
          web03: { ok: 5, changed: 2, failures: 0, skipped: 0, unreachable: 0 },
        },
      },
      ok: true,
    })

    expect(result.accounts.every((a) => a.actual === 'PRESENT')).toBe(true)
    expect(result.keys.every((k) => k.actual === 'INSTALLED')).toBe(true)
  })
})
