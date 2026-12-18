import { z } from 'zod'

export const UNIX_USERNAME = /^[a-z_][a-z0-9_-]{0,31}$/

export const DEFAULT_PROTECTED_ACCOUNTS = [
  'root',
  'daemon',
  'bin',
  'sys',
  'sync',
  'games',
  'man',
  'lp',
  'mail',
  'news',
  'uucp',
  'proxy',
  'www-data',
  'backup',
  'list',
  'irc',
  'gnats',
  'nobody',
  'systemd-network',
  'systemd-resolve',
  '_apt',
  'messagebus',
  'sshd',
  'ansible',
  'postgres',
]

export function protectedAccountSet(raw: string | undefined = process.env.PROTECTED_ACCOUNTS): Set<string> {
  const list =
    raw == null || raw.trim() === ''
      ? DEFAULT_PROTECTED_ACCOUNTS
      : raw.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean)
  const accounts = new Set(list)
  accounts.add('root')
  return accounts
}

export function unixUsernameError(name: string, accounts: Set<string> = protectedAccountSet()): string | null {
  if (!UNIX_USERNAME.test(name)) return 'invalid linux username'
  if (accounts.has(name)) return 'protected account'
  return null
}

export function unixUsernameSchema(accounts: Set<string> = protectedAccountSet()) {
  return z.string().superRefine((value, ctx) => {
    const error = unixUsernameError(value, accounts)
    if (error) ctx.addIssue({ code: 'custom', message: error })
  })
}
