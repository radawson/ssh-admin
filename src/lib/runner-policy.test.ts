import fs from 'fs'
import path from 'path'
import { validateContract, validateForRunner, ipInCidrs, parseInventoryHosts } from './runner-policy.cjs'

const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINvnouD5CazPdIbCTch8XI0uAqq7VRikmp+cnfLxa9vn molecule'

function payload(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    hosts: {
      web01: {
        address: '192.0.2.10',
        port: 22,
        host_keys: [key],
        accounts: [
          {
            name: 'jdoe',
            mode: 'personal',
            state: 'present',
            terminate_sessions: false,
            keys_present: [key],
            keys_absent: [],
          },
        ],
        ca: { enabled: false },
        ...overrides,
      },
    },
  }
}

const baseOpts = {
  hostSource: 'inventory',
  allowedHosts: [],
  allowedCidrs: [],
  protectedAccounts: ['root'],
  inventoryHosts: ['web01'],
  inventoryAddresses: { web01: '192.0.2.10' },
}

describe('job contract', () => {
  it('accepts a v1 payload and matches the published schema shape', () => {
    const schema = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'runner/schema/job-contract-v1.json'), 'utf8'))
    expect(schema.oneOf[0].required).toEqual(['version', 'hosts'])
    expect(validateContract(payload())).toEqual([])
    const broken = payload()
    delete (broken.hosts.web01 as { ca?: unknown }).ca
    expect(validateContract(broken).join(' ')).toMatch(/ca.enabled/)
  })

  it('rejects certificates, shared session kills, and protected accounts', () => {
    const certified = payload()
    certified.hosts.web01.ca = { enabled: true }
    expect(validateContract(certified).join(' ')).toMatch(/ca.enabled/)

    const shared = payload()
    shared.hosts.web01.accounts[0].mode = 'shared'
    shared.hosts.web01.accounts[0].terminate_sessions = true
    expect(validateContract(shared).join(' ')).toMatch(/shared/)

    const decision = validateForRunner(payload(), { ...baseOpts, protectedAccounts: ['root', 'jdoe'] })
    expect(decision.errors.join(' ')).toMatch(/protected/)
  })

  it('rejects a host missing from the inventory', () => {
    const decision = validateForRunner(payload(), { ...baseOpts, inventoryHosts: [] })
    expect(decision.errors.join(' ')).toMatch(/RUNNER_INVENTORY/)
  })

  it('rejects a payload address outside the allowed ranges', () => {
    const decision = validateForRunner(payload(), {
      ...baseOpts,
      hostSource: 'payload',
      allowedHosts: ['web*'],
      allowedCidrs: ['192.0.2.0/24'],
      inventoryHosts: [],
    })
    expect(decision.errors).toEqual([])
    const outside = payload()
    outside.hosts.web01.address = '198.51.100.8'
    const rejected = validateForRunner(outside, {
      ...baseOpts,
      hostSource: 'payload',
      allowedHosts: ['web*'],
      allowedCidrs: ['192.0.2.0/24'],
      inventoryHosts: [],
    })
    expect(rejected.errors.join(' ')).toMatch(/RUNNER_ALLOWED_CIDRS/)
  })

  it('parses an INI inventory and checks CIDRs', () => {
    expect(parseInventoryHosts('[all]\nweb01 ansible_host=192.0.2.10\n# skip\n')).toEqual(['web01'])
    expect(ipInCidrs('192.0.2.10', ['192.0.2.0/24'])).toBe(true)
    expect(ipInCidrs('192.0.2.10', ['10.0.0.0/8'])).toBe(false)
    expect(ipInCidrs('web01.example', ['192.0.2.0/24'])).toBe(false)
  })
})
