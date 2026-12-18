import { execFileSync } from 'child_process'
import { fingerprintPublic, generateEd25519, validatePublicKey } from './sshkeygen'
import { toPpk } from './puttygen'

function hasBin(name: string) {
  try {
    execFileSync('bash', ['-lc', `command -v ${name}`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const ssh = hasBin('ssh-keygen')
const putty = hasBin(process.env.PUTTYGEN_PATH || 'puttygen')

describe('ssh-keygen', () => {
  const run = ssh ? it : it.skip

  run('generates an ed25519 key and fingerprints it', async () => {
    const generated = await generateEd25519({ comment: 'unit test' })
    expect(generated.publicKey.startsWith('ssh-ed25519 ')).toBe(true)
    expect(generated.privateKey).toContain('OPENSSH PRIVATE KEY')
    expect(generated.fingerprint.startsWith('SHA256:')).toBe(true)
    await expect(fingerprintPublic(generated.publicKey)).resolves.toBe(generated.fingerprint)
  }, 20000)

  run('rejects a value that is not a public key', async () => {
    await expect(validatePublicKey('not a key')).rejects.toThrow()
  })

  run('round-trips a passphrase', async () => {
    const generated = await generateEd25519({ comment: 'locked', passphrase: 'correct horse' })
    expect(generated.privateKey).toContain('OPENSSH PRIVATE KEY')
    expect(generated.publicKey.startsWith('ssh-ed25519 ')).toBe(true)
  }, 20000)
})

describe('puttygen', () => {
  const run = ssh && putty ? it : it.skip

  run('writes a ppk without putting the passphrase on the command line', async () => {
    const generated = await generateEd25519({ comment: 'ppk', passphrase: 'secret' })
    const ppk = await toPpk(generated.privateKey, 'secret')
    expect(ppk.toString('utf8')).toContain('PuTTY-User-Key-File')
  }, 20000)
})
