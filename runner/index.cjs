'use strict'

const { spawn, execFile } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { validateForRunner, parseInventoryHosts } = require('../src/lib/runner-policy.cjs')

function envList(name) {
  return (process.env[name] || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function runnerOptions(inventoryHosts, inventoryAddresses) {
  return {
    hostSource: process.env.RUNNER_HOST_SOURCE || 'inventory',
    allowedHosts: envList('RUNNER_ALLOWED_HOSTS'),
    allowedCidrs: envList('RUNNER_ALLOWED_CIDRS'),
    protectedAccounts: envList('RUNNER_PROTECTED_ACCOUNTS').concat(['root']),
    inventoryHosts,
    inventoryAddresses,
  }
}

function listInventoryHosts() {
  const inventory = process.env.RUNNER_INVENTORY
  if (!inventory) return Promise.resolve({ hosts: [], addresses: {} })
  const bin = process.env.ANSIBLE_INVENTORY_BIN || 'ansible-inventory'
  return new Promise((resolve) => {
    execFile(bin, ['-i', inventory, '--list'], { timeout: 30000 }, (error, stdout) => {
      if (!error) {
        try {
          const data = JSON.parse(stdout)
          const hostvars = (data._meta && data._meta.hostvars) || {}
          const addresses = {}
          for (const [name, vars] of Object.entries(hostvars)) {
            if (vars && vars.ansible_host) addresses[name] = String(vars.ansible_host)
          }
          resolve({ hosts: Object.keys(hostvars), addresses })
          return
        } catch {
          // fall through to the INI parser
        }
      }
      const text = fs.existsSync(inventory) ? fs.readFileSync(inventory, 'utf8') : ''
      resolve({ hosts: parseInventoryHosts(text), addresses: {} })
    })
  })
}

async function api(pathname, options = {}) {
  const response = await fetch(`${process.env.SSH_ADMIN_URL.replace(/\/$/, '')}${pathname}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.SSH_ADMIN_RUNNER_TOKEN}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(60000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error || `runner API ${response.status}`)
  return body
}

function formatKnownHostsEntry(hostname, port) {
  if (port === 22) return hostname
  return `[${hostname}]:${port}`
}

function writeKnownHosts(dir, payload) {
  if (process.env.RUNNER_KNOWN_HOSTS === 'system') return null
  const file = path.join(dir, 'known_hosts')
  const lines = []
  for (const [name, host] of Object.entries(payload.hosts || {})) {
    const keys = Array.isArray(host.host_keys) ? host.host_keys : []
    if (!keys.length) throw new Error(`${name} has no approved host keys`)
    for (const key of keys) {
      lines.push(`${formatKnownHostsEntry(name, host.port)} ${key}`)
      if (host.address && host.address !== name) lines.push(`${formatKnownHostsEntry(host.address, host.port)} ${key}`)
    }
  }
  fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o600 })
  return file
}

function inventoryDocument(payload, options) {
  const hosts = {}
  for (const [name, host] of Object.entries(payload.hosts)) {
    const entry = { ssh_admin_accounts: host.accounts }
    if (options.via.get(name) === 'payload') {
      entry.ansible_host = host.address
      entry.ansible_port = host.port
    }
    hosts[name] = entry
  }
  return { all: { hosts } }
}

function runPlaybook(job, decision) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-admin-job-'))
  fs.chmodSync(dir, 0o700)
  const resultsPath = path.join(dir, 'results.json')
  const inventoryPath = path.join(dir, 'inventory.json')
  const extraPath = path.join(dir, 'extra.json')
  fs.writeFileSync(inventoryPath, JSON.stringify(inventoryDocument(job.payload, decision)))
  fs.writeFileSync(
    extraPath,
    JSON.stringify({
      ssh_admin_protected_accounts: envList('RUNNER_PROTECTED_ACCOUNTS').concat(['root']),
      ssh_admin_min_uid: Number(process.env.RUNNER_MIN_UID || 1000),
    }),
  )
  const known = process.env.RUNNER_KNOWN_HOSTS === 'system' ? null : writeKnownHosts(dir, job.payload)
  const args = []
  if (decision.useStaticInventory) args.push('-i', process.env.RUNNER_INVENTORY)
  args.push('-i', inventoryPath)
  args.push(process.env.RUNNER_PLAYBOOK, '--limit', Object.keys(job.payload.hosts).join(','), '--extra-vars', `@${extraPath}`)
  if (job.type === 'CHECK') args.push('--check', '--diff')
  const sshArgs = ['-o', 'StrictHostKeyChecking=yes']
  if (known) sshArgs.push('-o', `UserKnownHostsFile=${known}`)
  else if (process.env.RUNNER_KNOWN_HOSTS && process.env.RUNNER_KNOWN_HOSTS !== 'system') {
    sshArgs.push('-o', `UserKnownHostsFile=${process.env.RUNNER_KNOWN_HOSTS}`)
  }
  return new Promise((resolve) => {
    const child = spawn(process.env.ANSIBLE_PLAYBOOK_BIN || 'ansible-playbook', args, {
      cwd: dir,
      env: {
        ...process.env,
        SSH_ADMIN_RESULTS: resultsPath,
        ANSIBLE_CALLBACKS_ENABLED: 'ssh_admin_results',
        ANSIBLE_CALLBACK_PLUGINS: path.join(__dirname, 'callback_plugins'),
        ANSIBLE_HOST_KEY_CHECKING: 'True',
        ANSIBLE_SSH_ARGS: sshArgs.join(' '),
      },
    })
    let log = ''
    const append = (chunk) => {
      log += chunk.toString()
      if (log.length > 200000) log = log.slice(-200000)
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    child.on('close', (code) => {
      let results = { records: [] }
      if (fs.existsSync(resultsPath)) {
        try {
          results = JSON.parse(fs.readFileSync(resultsPath, 'utf8'))
        } catch {
          results = { records: [] }
        }
      }
      fs.rmSync(dir, { recursive: true, force: true })
      resolve({ ok: code === 0, log, results, error: code === 0 ? null : `ansible-playbook exited ${code}` })
    })
  })
}

function scanHosts(payload) {
  const bin = process.env.SSH_KEYSCAN_PATH || 'ssh-keyscan'
  const hostKeys = {}
  const tasks = payload.scan.map(
    (entry) =>
      new Promise((resolve) => {
        execFile(bin, ['-T', '5', '-p', String(entry.port), entry.address], { timeout: 20000 }, (error, stdout) => {
          if (error) {
            hostKeys[entry.name] = []
            resolve(error.message)
            return
          }
          hostKeys[entry.name] = stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#'))
            .map((line) => line.split(/\s+/).slice(1).join(' '))
          resolve(null)
        })
      }),
  )
  return Promise.all(tasks).then((errors) => ({
    ok: errors.every((error) => !error),
    results: { hostKeys },
    error: errors.filter(Boolean).join('; ') || null,
    log: '',
  }))
}

async function postLog(id, log) {
  for (let offset = 0; offset < log.length; offset += 32000) {
    await api(`/api/runner/jobs/${id}/log`, { method: 'POST', body: JSON.stringify({ chunk: log.slice(offset, offset + 32000) }) })
  }
}

async function finish(id, outcome) {
  if (outcome.log) await postLog(id, outcome.log)
  await api(`/api/runner/jobs/${id}/result`, {
    method: 'POST',
    body: JSON.stringify({ ok: outcome.ok, error: outcome.error, results: outcome.results || { records: [] } }),
  })
}

async function handle(job) {
  try {
    await handleJob(job)
  } catch (error) {
    await finish(job.id, { ok: false, error: error instanceof Error ? error.message : String(error), log: '', results: { records: [] } })
  }
}

async function handleJob(job) {
  const inventory = await listInventoryHosts()
  const decision = validateForRunner(job.payload, runnerOptions(inventory.hosts, inventory.addresses))
  if (decision.errors.length) {
    await finish(job.id, { ok: false, error: decision.errors.join('; '), log: '', results: { records: [] } })
    return
  }
  if (job.payload && job.payload.scan) {
    const outcome = await scanHosts(job.payload)
    await finish(job.id, outcome)
    return
  }
  const source = process.env.RUNNER_HOST_SOURCE || 'inventory'
  const via = new Map()
  for (const name of Object.keys(job.payload.hosts)) {
    const inInventory = inventory.hosts.includes(name)
    const usePayload = source === 'payload' || (source === 'both' && !inInventory)
    via.set(name, usePayload ? 'payload' : 'inventory')
  }
  const useStaticInventory = [...via.values()].includes('inventory')
  const outcome = await runPlaybook(job, { via, useStaticInventory })
  if (decision.warnings.length) outcome.log = `${decision.warnings.join('\n')}\n${outcome.log}`
  await finish(job.id, outcome)
}

async function loop() {
  const seconds = Number(process.env.RUNNER_POLL_SECONDS || 15)
  for (;;) {
    try {
      await api('/api/runner/heartbeat', { method: 'POST', body: '{}' })
      const claimed = await api('/api/runner/claim', { method: 'POST', body: '{}' })
      if (claimed.job) await handle(claimed.job)
    } catch (error) {
      console.error(error instanceof Error ? error.message : error)
    }
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
  }
}

if (require.main === module) {
  if (!process.env.SSH_ADMIN_URL || !process.env.SSH_ADMIN_RUNNER_TOKEN) {
    console.error('SSH_ADMIN_URL and SSH_ADMIN_RUNNER_TOKEN are required')
    process.exit(1)
  }
  loop()
}

module.exports = { runnerOptions, listInventoryHosts, formatKnownHostsEntry }
