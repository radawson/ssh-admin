import { validateContract } from './runner-policy.cjs'

export type PayloadServer = {
  id: string
  name: string
  address: string
  port: number
  hostKeys: string[]
  enabled: boolean
}

export type PayloadAccount = {
  serverId: string
  account: string
  desired: 'PRESENT' | 'LOCKED'
}

export type PayloadInstall = {
  serverId: string
  account: string
  desired: 'PRESENT' | 'ABSENT'
  publicKey: string
}

export type ApplyAccount = {
  name: string
  mode: 'personal' | 'shared'
  state: 'present' | 'locked'
  terminate_sessions: boolean
  keys_present: string[]
  keys_absent: string[]
}

export type ApplyPayload = {
  version: 1
  hosts: Record<string, { address: string; port: number; host_keys: string[]; ca: { enabled: false }; accounts: ApplyAccount[] }>
}

export function buildApplyPayload(input: {
  servers: PayloadServer[]
  accounts: PayloadAccount[]
  installations: PayloadInstall[]
  serverIds: string[]
  terminateSessions: boolean
}): ApplyPayload {
  const hosts: ApplyPayload['hosts'] = {}
  for (const server of input.servers) {
    if (!server.enabled || !input.serverIds.includes(server.id)) continue
    const accounts = input.accounts.filter((account) => account.serverId === server.id)
    const installs = input.installations.filter((install) => install.serverId === server.id)
    const names = [...new Set([...accounts.map((account) => account.account), ...installs.map((install) => install.account)])].sort()
    hosts[server.name] = {
      address: server.address,
      port: server.port,
      host_keys: server.hostKeys,
      ca: { enabled: false },
      accounts: names.map((name) => {
        const account = accounts.find((item) => item.account === name)
        const mode = account ? 'personal' : 'shared'
        const state = account?.desired === 'LOCKED' ? 'locked' : 'present'
        const mine = installs.filter((install) => install.account === name)
        return {
          name,
          mode,
          state,
          terminate_sessions: mode === 'personal' && state === 'locked' && input.terminateSessions,
          keys_present: mine.filter((install) => install.desired === 'PRESENT').map((install) => install.publicKey).sort(),
          keys_absent: mine.filter((install) => install.desired === 'ABSENT').map((install) => install.publicKey).sort(),
        }
      }),
    }
  }
  return { version: 1, hosts }
}

export function buildScanPayload(servers: { name: string; address: string; port: number }[]): {
  version: 1
  scan: { name: string; address: string; port: number }[]
} {
  return {
    version: 1,
    scan: servers.map((server) => ({ name: server.name, address: server.address, port: server.port })),
  }
}

export function assertContract(payload: unknown): void {
  const errors = validateContract(payload) as string[]
  if (errors.length) throw new Error(errors.join('; '))
}

export type InterpretedResults = {
  updateActual: boolean
  accounts: { serverName: string; account: string; mode: string; actual: 'PRESENT' | 'LOCKED' | 'FAILED' }[]
  keys: { serverName: string; account: string; publicKey: string; actual: 'INSTALLED' | 'REMOVED' | 'FAILED' }[]
  hostKeys: Record<string, string[]>
}

export function interpretResults(input: {
  jobType: 'APPLY' | 'CHECK' | 'HOSTKEY_SCAN'
  payload: { hosts?: Record<string, { accounts?: ApplyAccount[] }> }
  results: {
    records?: { host?: string; ok?: boolean; unreachable?: boolean; task?: string; msg?: string }[]
    hostKeys?: Record<string, string[]>
    stats?: Record<string, { unreachable?: number; failures?: number; ok?: number; changed?: number; skipped?: number }>
  } | null
  ok: boolean
}): InterpretedResults {
  if (input.jobType === 'HOSTKEY_SCAN') {
    const hostKeys = input.results?.hostKeys && typeof input.results.hostKeys === 'object' ? input.results.hostKeys : {}
    return { updateActual: false, accounts: [], keys: [], hostKeys }
  }
  const records = Array.isArray(input.results?.records) ? input.results.records : []
  const stats = input.results?.stats && typeof input.results.stats === 'object' ? input.results.stats : {}
  const failed = new Set(records.filter((record) => record && record.ok === false && record.host).map((record) => record.host as string))

  for (const [host, summary] of Object.entries(stats)) {
    if ((summary.unreachable ?? 0) > 0 || (summary.failures ?? 0) > 0) {
      failed.add(host)
    }
  }

  if (!input.ok && records.length === 0 && Object.keys(stats).length === 0) {
    for (const name of Object.keys(input.payload.hosts || {})) failed.add(name)
  }

  const accounts: InterpretedResults['accounts'] = []
  const keys: InterpretedResults['keys'] = []
  for (const [name, host] of Object.entries(input.payload.hosts || {})) {
    const bad = failed.has(name)
    for (const account of host.accounts || []) {
      accounts.push({
        serverName: name,
        account: account.name,
        mode: account.mode,
        actual: bad ? 'FAILED' : account.state === 'locked' ? 'LOCKED' : 'PRESENT',
      })
      for (const key of account.keys_present || []) {
        keys.push({ serverName: name, account: account.name, publicKey: key, actual: bad ? 'FAILED' : 'INSTALLED' })
      }
      for (const key of account.keys_absent || []) {
        keys.push({ serverName: name, account: account.name, publicKey: key, actual: bad ? 'FAILED' : 'REMOVED' })
      }
    }
  }
  return { updateActual: input.jobType === 'APPLY', accounts, keys, hostKeys: {} }
}
