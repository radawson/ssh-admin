const SECRET_KEY = /private|passphrase|secret|token|kek|password/i

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string' && value.includes('OPENSSH PRIVATE KEY')) return '[redacted]'
    return value
  }
  const output: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item)
  }
  return output
}
