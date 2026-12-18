import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

export const KEK_VERSION = 1
const HEADER = 4 + 1 + 12 + 16 + 32 + 12 + 16

export type KekMaterial = { key: Buffer; source: 'credentials' | 'env'; version: number }

export function parseKek(input: string | Buffer): Buffer {
  if (Buffer.isBuffer(input) && input.length === 32) return Buffer.from(input)
  const text = (Buffer.isBuffer(input) ? input.toString('utf8') : input).trim()
  if (/^[0-9a-fA-F]{64}$/.test(text)) return Buffer.from(text, 'hex')
  const decoded = Buffer.from(text, 'base64')
  if (decoded.length === 32 && decoded.toString('base64').replace(/=+$/, '') === text.replace(/=+$/, '')) {
    return decoded
  }
  throw new Error('KEK must be 32 bytes, as base64 or hex')
}

export function resolveKekMaterial(env: NodeJS.ProcessEnv = process.env): KekMaterial {
  if (env.NODE_ENV === 'production') {
    const directory = env.CREDENTIALS_DIRECTORY
    if (!directory) {
      throw new Error('Production requires the KEK from systemd-creds ($CREDENTIALS_DIRECTORY/ssh-admin-kek)')
    }
    const file = path.join(directory, 'ssh-admin-kek')
    if (!fs.existsSync(file)) {
      throw new Error(`KEK credential file not found: ${file}`)
    }
    return { key: parseKek(fs.readFileSync(file)), source: 'credentials', version: KEK_VERSION }
  }
  if (!env.KEY_ENCRYPTION_KEY) {
    throw new Error('KEY_ENCRYPTION_KEY is required outside production')
  }
  return { key: parseKek(env.KEY_ENCRYPTION_KEY), source: 'env', version: KEK_VERSION }
}

export function encryptString(plain: string, material: KekMaterial = resolveKekMaterial()): { blob: string; kekVersion: number } {
  const dek = crypto.randomBytes(32)
  const dataIv = crypto.randomBytes(12)
  const dataCipher = crypto.createCipheriv('aes-256-gcm', dek, dataIv)
  const ciphertext = Buffer.concat([dataCipher.update(plain, 'utf8'), dataCipher.final()])
  const dataTag = dataCipher.getAuthTag()

  const wrapIv = crypto.randomBytes(12)
  const wrapCipher = crypto.createCipheriv('aes-256-gcm', material.key, wrapIv)
  wrapCipher.setAAD(Buffer.from(`ssh-admin-dek-v${material.version}`))
  const wrapped = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()])
  const wrapTag = wrapCipher.getAuthTag()
  dek.fill(0)
  if (wrapped.length !== 32) throw new Error('wrapped data key has an unexpected length')

  const blob = Buffer.concat([
    Buffer.from('SAK1'),
    Buffer.from([material.version]),
    wrapIv,
    wrapTag,
    wrapped,
    dataIv,
    dataTag,
    ciphertext,
  ])
  return { blob: blob.toString('base64'), kekVersion: material.version }
}

export function decryptString(blob: string, material: KekMaterial = resolveKekMaterial()): string {
  const buf = Buffer.from(blob, 'base64')
  if (buf.length < HEADER || buf.subarray(0, 4).toString() !== 'SAK1') {
    throw new Error('encrypted secret is corrupt')
  }
  const version = buf[4]
  if (version !== material.version) {
    throw new Error(`KEK version ${version} is not available`)
  }
  let offset = 5
  const wrapIv = buf.subarray(offset, offset + 12)
  offset += 12
  const wrapTag = buf.subarray(offset, offset + 16)
  offset += 16
  const wrapped = buf.subarray(offset, offset + 32)
  offset += 32
  const dataIv = buf.subarray(offset, offset + 12)
  offset += 12
  const dataTag = buf.subarray(offset, offset + 16)
  offset += 16
  const ciphertext = buf.subarray(offset)

  const wrapDecipher = crypto.createDecipheriv('aes-256-gcm', material.key, wrapIv)
  wrapDecipher.setAAD(Buffer.from(`ssh-admin-dek-v${version}`))
  wrapDecipher.setAuthTag(wrapTag)
  const dek = Buffer.concat([wrapDecipher.update(wrapped), wrapDecipher.final()])
  try {
    const dataDecipher = crypto.createDecipheriv('aes-256-gcm', dek, dataIv)
    dataDecipher.setAuthTag(dataTag)
    return Buffer.concat([dataDecipher.update(ciphertext), dataDecipher.final()]).toString('utf8')
  } finally {
    dek.fill(0)
  }
}
