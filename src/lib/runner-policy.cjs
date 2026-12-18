'use strict'

const KEY_TYPES = [
  'ssh-ed25519',
  'ssh-rsa',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'sk-ssh-ed25519@openssh.com',
  'sk-ecdsa-sha2-nistp256@openssh.com',
]

const PUBLIC_KEY = new RegExp(
  '^(' +
    KEY_TYPES.map((type) => type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ') [A-Za-z0-9+/]+=*(?: [^\\s].*)?$',
)

const ACCOUNT = /^[a-z_][a-z0-9_-]{0,31}$/
const HOST = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

function isPublicKey(value) {
  return typeof value === 'string' && value.length < 8192 && !/[\r\n]/.test(value) && PUBLIC_KEY.test(value)
}

function ipv4ToInt(ip) {
  if (typeof ip !== 'string' || !IPV4.test(ip)) return null
  const parts = ip.split('.').map(Number)
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0
}

function ipInCidrs(ip, cidrs) {
  const value = ipv4ToInt(ip)
  if (value == null || !Array.isArray(cidrs) || cidrs.length === 0) return false
  return cidrs.some((cidr) => {
    if (typeof cidr !== 'string' || !cidr.includes('/')) return false
    const [base, bitsRaw] = cidr.split('/')
    const bits = Number(bitsRaw)
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false
    const baseInt = ipv4ToInt(base)
    if (baseInt == null) return false
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
    return (value & mask) === (baseInt & mask)
  })
}

function hostAllowed(name, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return false
  return patterns.some((pattern) => {
    if (typeof pattern !== 'string' || !pattern) return false
    if (pattern.startsWith('re:')) {
      try {
        return new RegExp(pattern.slice(3)).test(name)
      } catch {
        return false
      }
    }
    const expression =
      '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'
    return new RegExp(expression).test(name)
  })
}

function parseInventoryHosts(text) {
  const hosts = []
  for (const line of String(text).split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';') || trimmed.startsWith('[')) continue
    const name = trimmed.split(/\s+/)[0]
    if (name) hosts.push(name)
  }
  return hosts
}

function validateAccount(account, errors, where) {
  if (!account || typeof account !== 'object') {
    errors.push(`${where}: account must be an object`)
    return
  }
  const allowed = ['name', 'mode', 'state', 'terminate_sessions', 'keys_present', 'keys_absent']
  for (const key of Object.keys(account)) {
    if (!allowed.includes(key)) errors.push(`${where}: unexpected field ${key}`)
  }
  if (!ACCOUNT.test(account.name || '')) errors.push(`${where}: invalid account name`)
  if (account.mode !== 'personal' && account.mode !== 'shared') {
    errors.push(`${where}: mode must be personal or shared`)
  }
  if (account.state !== 'present' && account.state !== 'locked') {
    errors.push(`${where}: state must be present or locked`)
  }
  if (typeof account.terminate_sessions !== 'boolean') {
    errors.push(`${where}: terminate_sessions must be boolean`)
  }
  if (account.mode === 'shared' && account.terminate_sessions) {
    errors.push(`${where}: terminate_sessions is not allowed on shared accounts`)
  }
  if (account.mode === 'shared' && account.state !== 'present') {
    errors.push(`${where}: shared accounts cannot be locked`)
  }
  if (account.mode === 'personal' && account.state === 'present' && account.terminate_sessions) {
    errors.push(`${where}: terminate_sessions is only allowed when a personal account is locked`)
  }
  for (const field of ['keys_present', 'keys_absent']) {
    if (!Array.isArray(account[field])) {
      errors.push(`${where}: ${field} must be an array`)
      continue
    }
    account[field].forEach((key, index) => {
      if (!isPublicKey(key)) errors.push(`${where}: ${field}[${index}] is not a bare public key`)
    })
  }
}

function validateHost(name, host, errors) {
  if (!HOST.test(name)) errors.push(`invalid host name ${name}`)
  if (!host || typeof host !== 'object') {
    errors.push(`${name}: host must be an object`)
    return
  }
  const allowed = ['address', 'port', 'accounts', 'ca', 'host_keys']
  for (const key of Object.keys(host)) {
    if (!allowed.includes(key)) errors.push(`${name}: unexpected field ${key}`)
  }
  if (typeof host.address !== 'string' || !host.address || /\s/.test(host.address)) {
    errors.push(`${name}: address is required`)
  }
  if (!Number.isInteger(host.port) || host.port < 1 || host.port > 65535) {
    errors.push(`${name}: port must be 1-65535`)
  }
  if (!host.ca || typeof host.ca !== 'object' || host.ca.enabled !== false || Object.keys(host.ca).length !== 1) {
    errors.push(`${name}: ca.enabled must be false in v1`)
  }
  if (host.host_keys != null) {
    if (!Array.isArray(host.host_keys)) errors.push(`${name}: host_keys must be an array`)
    else {
      host.host_keys.forEach((key, index) => {
        if (!isPublicKey(key)) errors.push(`${name}: host_keys[${index}] is not a public key`)
      })
    }
  }
  if (!Array.isArray(host.accounts)) {
    errors.push(`${name}: accounts must be an array`)
    return
  }
  host.accounts.forEach((account, index) => validateAccount(account, errors, `${name}.accounts[${index}]`))
}

function validateContract(payload) {
  const errors = []
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return ['payload must be an object']
  if (payload.version !== 1) errors.push('version must be 1')
  const isScan = Object.prototype.hasOwnProperty.call(payload, 'scan')
  const isApply = Object.prototype.hasOwnProperty.call(payload, 'hosts')
  if (isScan === isApply) errors.push('payload must contain exactly one of hosts or scan')
  for (const key of Object.keys(payload)) {
    if (key !== 'version' && key !== 'hosts' && key !== 'scan') errors.push(`unexpected field ${key}`)
  }
  if (isApply) {
    if (!payload.hosts || typeof payload.hosts !== 'object' || Array.isArray(payload.hosts)) {
      errors.push('hosts must be an object')
    } else if (Object.keys(payload.hosts).length === 0) {
      errors.push('hosts must not be empty')
    } else {
      for (const [name, host] of Object.entries(payload.hosts)) validateHost(name, host, errors)
    }
  }
  if (isScan) {
    if (!Array.isArray(payload.scan) || payload.scan.length === 0) errors.push('scan must be a non-empty array')
    else {
      payload.scan.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') {
          errors.push(`scan[${index}] must be an object`)
          return
        }
        for (const key of Object.keys(entry)) {
          if (!['name', 'address', 'port'].includes(key)) errors.push(`scan[${index}]: unexpected field ${key}`)
        }
        if (!HOST.test(entry.name || '')) errors.push(`scan[${index}]: invalid name`)
        if (typeof entry.address !== 'string' || !entry.address) errors.push(`scan[${index}]: address is required`)
        if (!Number.isInteger(entry.port) || entry.port < 1 || entry.port > 65535) {
          errors.push(`scan[${index}]: bad port`)
        }
      })
    }
  }
  return errors
}

function resolveHost(name, address, opts) {
  const inventory = new Set(opts.inventoryHosts || [])
  const patterns = opts.allowedHosts || []
  const inInventory = inventory.has(name)
  const patternOk = patterns.length > 0 && hostAllowed(name, patterns)
  const source = opts.hostSource || 'inventory'
  const warnings = []
  const inventoryAddress = opts.inventoryAddresses && opts.inventoryAddresses[name]
  if (inventoryAddress && inventoryAddress !== address) {
    warnings.push(`${name}: payload address ${address} ignored; inventory has ${inventoryAddress}`)
  }

  const fromPayload = () => {
    if (!patternOk) return { error: `${name} is not in RUNNER_ALLOWED_HOSTS` }
    if (!ipInCidrs(address, opts.allowedCidrs || [])) {
      return { error: `${name} address ${address} is outside RUNNER_ALLOWED_CIDRS` }
    }
    return { via: 'payload', warnings: [] }
  }

  if (source === 'inventory') {
    if (!inInventory) return { error: `${name} is not in RUNNER_INVENTORY` }
    if (patterns.length && !patternOk) return { error: `${name} is not in RUNNER_ALLOWED_HOSTS` }
    return { via: 'inventory', warnings }
  }
  if (source === 'payload') return fromPayload()
  if (source === 'both') {
    if (inInventory && (patterns.length === 0 || patternOk)) return { via: 'inventory', warnings }
    return fromPayload()
  }
  return { error: `unknown RUNNER_HOST_SOURCE ${source}` }
}

function validateForRunner(payload, opts) {
  const errors = validateContract(payload)
  const warnings = []
  if (errors.length) return { errors, warnings }
  const protectedAccounts = new Set(opts.protectedAccounts || [])
  const hosts = payload.hosts
    ? Object.entries(payload.hosts).map(([name, host]) => ({ name, address: host.address, accounts: host.accounts }))
    : payload.scan.map((entry) => ({ name: entry.name, address: entry.address, accounts: [] }))

  for (const host of hosts) {
    const resolved = resolveHost(host.name, host.address, opts)
    if (resolved.error) errors.push(resolved.error)
    else if (resolved.warnings) warnings.push(...resolved.warnings)
    for (const account of host.accounts) {
      if (protectedAccounts.has(account.name)) errors.push(`${host.name}: account ${account.name} is protected`)
    }
  }
  return { errors, warnings }
}

module.exports = {
  validateContract,
  validateForRunner,
  ipInCidrs,
  hostAllowed,
  parseInventoryHosts,
  isPublicKey,
}
