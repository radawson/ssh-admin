import fs from 'fs'
import os from 'os'
import path from 'path'
import { decryptString, encryptString, parseKek, resolveKekMaterial } from './crypto'

const KEY = Buffer.alloc(32, 7).toString('base64')

describe('envelope encryption', () => {
  const original = process.env.NODE_ENV

  afterEach(() => {
    ;(process.env as { NODE_ENV?: string }).NODE_ENV = original
    delete process.env.CREDENTIALS_DIRECTORY
    process.env.KEY_ENCRYPTION_KEY = KEY
  })

  it('round-trips unicode and reports the KEK version', () => {
    ;(process.env as { NODE_ENV?: string }).NODE_ENV = 'test'
    process.env.KEY_ENCRYPTION_KEY = KEY
    const material = resolveKekMaterial()
    const encrypted = encryptString('päss phrase 🔑', material)
    expect(encrypted.kekVersion).toBe(1)
    expect(decryptString(encrypted.blob, material)).toBe('päss phrase 🔑')
  })

  it('rejects tampered ciphertext', () => {
    ;(process.env as { NODE_ENV?: string }).NODE_ENV = 'test'
    process.env.KEY_ENCRYPTION_KEY = KEY
    const material = resolveKekMaterial()
    const encrypted = encryptString('secret', material)
    const buf = Buffer.from(encrypted.blob, 'base64')
    buf[buf.length - 1] ^= 0xff
    expect(() => decryptString(buf.toString('base64'), material)).toThrow()
  })

  it('loads the KEK from systemd credentials in production and ignores the env var', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-admin-kek-'))
    fs.writeFileSync(path.join(dir, 'ssh-admin-kek'), KEY + '\n')
    ;(process.env as { NODE_ENV?: string }).NODE_ENV = 'production'
    process.env.KEY_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64')
    expect(() => resolveKekMaterial()).toThrow(/systemd-creds/)
    process.env.CREDENTIALS_DIRECTORY = dir
    const material = resolveKekMaterial()
    expect(material.source).toBe('credentials')
    expect(material.key).toEqual(parseKek(KEY))
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rejects a short key', () => {
    expect(() => parseKek('abcd')).toThrow(/32 bytes/)
  })
})
