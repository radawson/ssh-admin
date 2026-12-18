import { formatRfc5424 } from './syslog'

describe('syslog format', () => {
  it('emits an RFC 5424 line with a JSON body', () => {
    const line = formatRfc5424({
      facility: 'local0',
      severity: 'notice',
      timestamp: new Date('2026-12-18T15:04:05.000Z'),
      hostname: 'app.example',
      appName: 'ssh-admin',
      procId: '42',
      msgId: 'key.reveal',
      message: { action: 'key.reveal', entityId: 'abc' },
    })
    expect(line).toBe(
      '<133>1 2026-12-18T15:04:05.000Z app.example ssh-admin 42 key.reveal - {"action":"key.reveal","entityId":"abc"}',
    )
  })

  it('uses info severity 6 for local0', () => {
    const line = formatRfc5424({
      severity: 'info',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
      hostname: 'host',
      appName: 'ssh-admin',
      procId: '1',
      msgId: 'sync',
      message: { ok: true },
    })
    expect(line.startsWith('<134>1 ')).toBe(true)
    expect(line.endsWith('- {"ok":true}')).toBe(true)
  })
})
