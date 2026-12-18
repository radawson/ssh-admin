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
