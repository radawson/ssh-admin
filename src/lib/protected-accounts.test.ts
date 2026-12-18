import { protectedAccountSet, unixUsernameError, unixUsernameSchema } from './protected-accounts'

describe('protected accounts', () => {
  it('always includes root and the shipped defaults', () => {
    const accounts = protectedAccountSet('')
    expect(accounts.has('root')).toBe(true)
    expect(accounts.has('sshd')).toBe(true)
  })

  it('uses the configured list and still refuses root', () => {
    const accounts = protectedAccountSet('ansible,postgres')
    expect(accounts.has('ansible')).toBe(true)
    expect(accounts.has('sshd')).toBe(false)
    expect(unixUsernameError('root', accounts)).toBe('protected account')
  })

  it('rejects dotted, uppercase, and protected names in zod', () => {
    const schema = unixUsernameSchema(protectedAccountSet(''))
    expect(schema.safeParse('first.last').success).toBe(false)
    expect(schema.safeParse('Alice').success).toBe(false)
    expect(schema.safeParse('root').success).toBe(false)
    expect(schema.safeParse('jdoe').success).toBe(true)
  })
})
