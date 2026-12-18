import { renderManualInstructions } from './manual'
import { zipStore } from './zip'

const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINvnouD5CazPdIbCTch8XI0uAqq7VRikmp+cnfLxa9vn molecule'

describe('manual instructions and export zip', () => {
  it('resets expiry for a present account and does not lock a shared account', () => {
    const text = renderManualInstructions('web01', [
      { name: 'jdoe', mode: 'personal', state: 'present', keysPresent: [key], keysAbsent: [] },
      { name: 'deploy', mode: 'shared', state: 'present', keysPresent: [key], keysAbsent: [] },
    ])
    expect(text).toContain("usermod -p '*' jdoe")
    expect(text).toContain('chage -E -1 jdoe')
    expect(text).toContain('must already exist')
    expect(text).not.toContain('usermod -L deploy')
  })

  it('stores a zip that contains the contract and no private key', () => {
    const zip = zipStore([
      { name: 'contract.json', data: JSON.stringify({ version: 1, hosts: {} }) },
      { name: 'ansible/site.yml', data: '---\n' },
    ])
    expect(zip.subarray(0, 2).toString()).toBe('PK')
    expect(zip.toString('utf8')).toContain('contract.json')
    expect(zip.toString('utf8')).not.toContain('OPENSSH PRIVATE KEY')
  })
})
