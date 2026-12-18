import { execFile } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { promisify } from 'util'

const exec = promisify(execFile)

function bin(): string {
  return process.env.SSH_KEYGEN_PATH || 'ssh-keygen'
}

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssh-admin-'))
  await fs.chmod(dir, 0o700)
  return dir
}

export type GeneratedKey = {
  privateKey: string
  publicKey: string
  fingerprint: string
  type: 'ed25519'
}

// ssh-keygen -N puts the passphrase in the process arguments for the short
// time generation takes. Run this app on a dedicated host.
export async function generateEd25519(options: { comment: string; passphrase?: string }): Promise<GeneratedKey> {
  assertText(options.comment, 'comment')
  if (options.passphrase) assertText(options.passphrase, 'passphrase')
  const dir = await tempDir()
  const file = path.join(dir, 'key')
  try {
    await exec(bin(), ['-q', '-t', 'ed25519', '-a', '100', '-N', options.passphrase ?? '', '-C', options.comment, '-f', file], {
      timeout: 30000,
    })
    const privateKey = await fs.readFile(file, 'utf8')
    const publicKey = (await fs.readFile(`${file}.pub`, 'utf8')).trim()
    const fingerprint = await fingerprintPublic(publicKey)
    return { privateKey, publicKey, fingerprint, type: 'ed25519' }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

export async function fingerprintPublic(publicKey: string): Promise<string> {
  const normalized = publicKey.trim()
  if (!normalized || normalized.includes('\n')) throw new Error('public key must be a single line')
  const dir = await tempDir()
  const file = path.join(dir, 'key.pub')
  try {
    await fs.writeFile(file, normalized + '\n', { mode: 0o600 })
    const { stdout } = await exec(bin(), ['-l', '-f', file], { timeout: 10000 })
    const match = stdout.match(/SHA256:[A-Za-z0-9+/]+/)
    if (!match) throw new Error('ssh-keygen did not return a fingerprint')
    return match[0]
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

export async function validatePublicKey(publicKey: string): Promise<{ publicKey: string; fingerprint: string }> {
  const normalized = publicKey.trim()
  const fingerprint = await fingerprintPublic(normalized)
  return { publicKey: normalized, fingerprint }
}

function assertText(value: string, label: string) {
  if (/[\r\n\0]/.test(value)) throw new Error(`${label} cannot contain newlines`)
}
