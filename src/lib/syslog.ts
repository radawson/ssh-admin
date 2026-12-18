import dgram from 'dgram'
import net from 'net'
import os from 'os'
import tls from 'tls'

const FACILITIES: Record<string, number> = {
  user: 1,
  daemon: 3,
  auth: 4,
  authpriv: 10,
  local0: 16,
  local1: 17,
  local2: 18,
  local3: 19,
  local4: 20,
  local5: 21,
  local6: 22,
  local7: 23,
}

export const SEVERITIES = {
  emerg: 0,
  alert: 1,
  crit: 2,
  err: 3,
  warning: 4,
  notice: 5,
  info: 6,
  debug: 7,
} as const

export type Severity = keyof typeof SEVERITIES

export function formatRfc5424(options: {
  facility?: string
  severity: Severity
  timestamp: Date
  hostname: string
  appName: string
  procId: string
  msgId: string
  message: unknown
}): string {
  const facility = FACILITIES[options.facility || 'local0'] ?? FACILITIES.local0
  const pri = facility * 8 + SEVERITIES[options.severity]
  const message = JSON.stringify(options.message).replace(/[\u0000-\u001F]/g, ' ')
  return `<${pri}>1 ${options.timestamp.toISOString()} ${token(options.hostname)} ${token(options.appName) || 'ssh-admin'} ${token(options.procId)} ${token(options.msgId)} - ${message}`
}

function token(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 48)
  return cleaned || '-'
}

export type SyslogConfig = {
  host?: string
  port?: number
  protocol?: string
  facility?: string
  appName?: string
  hostname?: string
}

function configFromEnv(env: NodeJS.ProcessEnv = process.env): SyslogConfig {
  return {
    host: env.SYSLOG_HOST || undefined,
    port: env.SYSLOG_PORT ? Number(env.SYSLOG_PORT) : 514,
    protocol: (env.SYSLOG_PROTOCOL || 'udp').toLowerCase(),
    facility: env.SYSLOG_FACILITY || 'local0',
    appName: env.SYSLOG_APP_NAME || 'ssh-admin',
    hostname: env.SYSLOG_HOSTNAME || os.hostname(),
  }
}

export function buildSyslogLine(severity: Severity, msgId: string, message: unknown, env: NodeJS.ProcessEnv = process.env, now = new Date()): string {
  const config = configFromEnv(env)
  return formatRfc5424({
    facility: config.facility,
    severity,
    timestamp: now,
    hostname: config.hostname || 'localhost',
    appName: config.appName || 'ssh-admin',
    procId: String(process.pid),
    msgId,
    message,
  })
}

export async function sendSyslog(severity: Severity, msgId: string, message: unknown, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const line = buildSyslogLine(severity, msgId, message, env)
  const config = configFromEnv(env)
  if (!config.host) {
    process.stdout.write(line + '\n')
    return
  }
  const port = config.port || 514
  if (config.protocol === 'udp') {
    await sendUdp(config.host, port, line)
    return
  }
  const framed = `${Buffer.byteLength(line)} ${line}`
  if (config.protocol === 'tcp') {
    await sendTcp(config.host, port, framed)
    return
  }
  if (config.protocol === 'tls') {
    await sendTls(config.host, port, framed, env.SYSLOG_TLS_INSECURE === 'true')
    return
  }
  throw new Error(`unsupported SYSLOG_PROTOCOL ${config.protocol}`)
}

function sendUdp(host: string, port: number, line: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4')
    socket.send(Buffer.from(line), port, host, (error) => {
      socket.close()
      if (error) reject(error)
      else resolve()
    })
  })
}

function sendTcp(host: string, port: number, framed: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port }, () => {
      socket.end(framed, () => resolve())
    })
    socket.setTimeout(5000, () => socket.destroy(new Error('syslog tcp timeout')))
    socket.on('error', reject)
  })
}

function sendTls(host: string, port: number, framed: string, insecure: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: !insecure }, () => {
      socket.end(framed, () => resolve())
    })
    socket.setTimeout(5000, () => socket.destroy(new Error('syslog tls timeout')))
    socket.on('error', reject)
  })
}
