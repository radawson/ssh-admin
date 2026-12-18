'use strict'

const { formatKnownHostsEntry } = require('./index.cjs')

describe('formatKnownHostsEntry', () => {
  it('returns bare hostname for port 22', () => {
    expect(formatKnownHostsEntry('example.com', 22)).toBe('example.com')
    expect(formatKnownHostsEntry('192.0.2.10', 22)).toBe('192.0.2.10')
    expect(formatKnownHostsEntry('web01.internal', 22)).toBe('web01.internal')
  })

  it('returns bracketed hostname with port for non-22 ports', () => {
    expect(formatKnownHostsEntry('example.com', 2222)).toBe('[example.com]:2222')
    expect(formatKnownHostsEntry('192.0.2.10', 2222)).toBe('[192.0.2.10]:2222')
    expect(formatKnownHostsEntry('web01.internal', 8022)).toBe('[web01.internal]:8022')
  })

  it('returns bracketed format for other common SSH ports', () => {
    expect(formatKnownHostsEntry('host.example', 22222)).toBe('[host.example]:22222')
    expect(formatKnownHostsEntry('host.example', 443)).toBe('[host.example]:443')
  })
})
