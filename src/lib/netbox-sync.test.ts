import { buildNetBoxAuthHeader } from './netbox-sync'

describe('buildNetBoxAuthHeader', () => {
  describe('v1 tokens', () => {
    it('formats a bare v1 token with Token scheme', () => {
      expect(buildNetBoxAuthHeader('abc123def456')).toBe('Token abc123def456')
    })

    it('preserves explicit Token prefix without doubling', () => {
      expect(buildNetBoxAuthHeader('Token abc123def456')).toBe('Token abc123def456')
    })

    it('handles Token prefix case-insensitively', () => {
      expect(buildNetBoxAuthHeader('TOKEN abc123def456')).toBe('Token abc123def456')
      expect(buildNetBoxAuthHeader('token abc123def456')).toBe('Token abc123def456')
    })

    it('converts Bearer prefix to Token for v1 tokens', () => {
      expect(buildNetBoxAuthHeader('Bearer abc123def456')).toBe('Token abc123def456')
      expect(buildNetBoxAuthHeader('BEARER abc123def456')).toBe('Token abc123def456')
    })
  })

  describe('v2 tokens (nbt_...)', () => {
    it('formats a bare v2 token with Bearer scheme', () => {
      expect(buildNetBoxAuthHeader('nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
    })

    it('preserves explicit Bearer prefix without doubling', () => {
      expect(buildNetBoxAuthHeader('Bearer nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
    })

    it('handles Bearer prefix case-insensitively', () => {
      expect(buildNetBoxAuthHeader('BEARER nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
      expect(buildNetBoxAuthHeader('bearer nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
    })

    it('converts Token prefix to Bearer for nbt_ tokens', () => {
      expect(buildNetBoxAuthHeader('Token nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
    })
  })

  describe('whitespace handling', () => {
    it('trims leading whitespace', () => {
      expect(buildNetBoxAuthHeader('  abc123def456')).toBe('Token abc123def456')
      expect(buildNetBoxAuthHeader('  nbt_abc123def456')).toBe('Bearer nbt_abc123def456')
    })

    it('trims trailing whitespace', () => {
      expect(buildNetBoxAuthHeader('abc123def456  ')).toBe('Token abc123def456')
      expect(buildNetBoxAuthHeader('nbt_abc123def456  ')).toBe('Bearer nbt_abc123def456')
    })

    it('trims whitespace around prefix', () => {
      expect(buildNetBoxAuthHeader('  Bearer   nbt_abc123def456  ')).toBe('Bearer nbt_abc123def456')
      expect(buildNetBoxAuthHeader('  Token   abc123def456  ')).toBe('Token abc123def456')
    })
  })

  describe('error cases', () => {
    it('throws on empty string', () => {
      expect(() => buildNetBoxAuthHeader('')).toThrow('NetBox token cannot be empty')
    })

    it('throws on whitespace-only string', () => {
      expect(() => buildNetBoxAuthHeader('   ')).toThrow('NetBox token cannot be empty')
    })

    it('throws on prefix-only string', () => {
      expect(() => buildNetBoxAuthHeader('Bearer ')).toThrow('NetBox token cannot be empty')
      expect(() => buildNetBoxAuthHeader('Token ')).toThrow('NetBox token cannot be empty')
    })
  })
})
