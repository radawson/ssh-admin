import fs from 'fs'
import path from 'path'
import { zipStore } from './zip'

export function bundleExport(contract: unknown): Buffer {
  const root = process.cwd()
  const files: { name: string; data: Buffer }[] = [
    { name: 'contract.json', data: Buffer.from(JSON.stringify(contract, null, 2)) },
  ]
  const ansible = path.join(root, 'ansible')
  walk(ansible, ansible, files)
  const text = files.map((file) => file.data.toString('utf8')).join('\n')
  if (text.includes('OPENSSH PRIVATE KEY') || text.includes('BEGIN PRIVATE')) {
    throw new Error('export refused: private key material was included')
  }
  return zipStore(files)
}

function walk(dir: string, base: string, files: { name: string; data: Buffer }[]) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'molecule') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, base, files)
    else if (entry.isFile()) {
      files.push({ name: path.posix.join('ansible', path.relative(base, full).split(path.sep).join('/')), data: fs.readFileSync(full) })
    }
  }
}
