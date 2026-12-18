import { execFile } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { promisify } from 'util'

const exec = promisify(execFile)

function bin(): string {
  return process.env.PUTTYGEN_PATH || 'puttygen'
}

export async function toPpk(privateKey: string, passphrase: string | null): Promise<Buffer> {
  if (passphrase && /[\r\n\0]/.test(passphrase)) throw new Error('passphrase cannot contain newlines')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssh-admin-ppk-'))
  await fs.chmod(dir, 0o700)
  const input = path.join(dir, 'key')
  const output = path.join(dir, 'key.ppk')
  const oldPass = path.join(dir, 'old')
  const nextPass = path.join(dir, 'new')
  try {
    await fs.writeFile(input, privateKey, { mode: 0o600 })
    const args = [input, '-O', 'private', '-o', output]
    if (passphrase) {
      await fs.writeFile(oldPass, passphrase, { mode: 0o600 })
      await fs.writeFile(nextPass, passphrase, { mode: 0o600 })
      args.push('--old-passphrase', oldPass, '--new-passphrase', nextPass)
    }
    await exec(bin(), args, { timeout: 20000 })
    return await fs.readFile(output)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
