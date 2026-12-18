import { isPublicKey } from './runner-policy.cjs'

export type ManualAccount = {
  name: string
  mode: 'personal' | 'shared'
  state: 'present' | 'locked'
  keysPresent: string[]
  keysAbsent: string[]
}

export function renderManualInstructions(serverName: string, accounts: ManualAccount[]): string {
  const lines = [
    `# ${serverName}`,
    '# Paste the key lines yourself. Do not replace the whole authorized_keys file.',
    '# Removing a key does not end SSH sessions that are already open.',
    '',
  ]
  for (const account of accounts) {
    const present = account.keysPresent.filter(isPublicKey)
    const absent = account.keysAbsent.filter(isPublicKey)
    if (account.mode === 'personal' && account.state === 'present') {
      lines.push(`# personal account ${account.name} — create, or re-enable after a lock`)
      lines.push(`sudo useradd -m -s /bin/bash ${shellArg(account.name)} 2>/dev/null || true`)
      lines.push(`sudo usermod -p '*' ${shellArg(account.name)}`)
      lines.push(`sudo chage -E -1 ${shellArg(account.name)}`)
      lines.push(`# add to ~${account.name}/.ssh/authorized_keys`)
      lines.push(...present)
      if (absent.length) {
        lines.push(`# remove from ~${account.name}/.ssh/authorized_keys`)
        lines.push(...absent)
      }
    } else if (account.mode === 'personal') {
      lines.push(`# personal account ${account.name} — lock. The home directory is kept.`)
      lines.push(`sudo usermod -L ${shellArg(account.name)}`)
      lines.push(`sudo chage -E 0 ${shellArg(account.name)}`)
      lines.push(`# remove from ~${account.name}/.ssh/authorized_keys`)
      lines.push(...absent, ...present)
    } else {
      lines.push(`# shared account ${account.name} — must already exist. It is not created or locked.`)
      lines.push(`# add to ~${account.name}/.ssh/authorized_keys`)
      lines.push(...present)
      if (absent.length) {
        lines.push('# remove these lines')
        lines.push(...absent)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}

function shellArg(value: string): string {
  if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(value)) throw new Error('refusing to render an unsafe account name')
  return value
}
