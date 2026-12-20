import {
  adminRoleNames,
  decodeJwtPayload,
  extractRoles,
  isAdmin,
  profileIsAdmin,
} from './admin-roles'

/**
 * Create a valid JWT with the given payload. Does NOT sign properly,
 * but the structure is valid for decoding.
 */
function makeJwt(payload: object): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = Buffer.from('fake-signature').toString('base64url')
  return `${header}.${body}.${sig}`
}

describe('adminRoleNames', () => {
  const previous = process.env.KEYCLOAK_ADMIN_ROLES

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.KEYCLOAK_ADMIN_ROLES
    } else {
      process.env.KEYCLOAK_ADMIN_ROLES = previous
    }
  })

  it('defaults to admin,ssh_admin', () => {
    delete process.env.KEYCLOAK_ADMIN_ROLES
    expect(adminRoleNames()).toEqual(['admin', 'ssh_admin'])
  })

  it('parses comma-separated list and normalizes to lowercase', () => {
    expect(adminRoleNames('SuperAdmin, Moderator, viewer')).toEqual([
      'superadmin',
      'moderator',
      'viewer',
    ])
  })

  it('filters out empty values', () => {
    expect(adminRoleNames('admin,,ssh_admin,')).toEqual(['admin', 'ssh_admin'])
  })
})

describe('decodeJwtPayload', () => {
  it('decodes a valid JWT payload', () => {
    const payload = { sub: '123', realm_access: { roles: ['admin'] } }
    const token = makeJwt(payload)
    expect(decodeJwtPayload(token)).toMatchObject(payload)
  })

  it('returns undefined for undefined input', () => {
    expect(decodeJwtPayload(undefined)).toBeUndefined()
  })

  it('returns undefined for empty string', () => {
    expect(decodeJwtPayload('')).toBeUndefined()
  })

  it('returns undefined for non-string input', () => {
    expect(decodeJwtPayload(123 as unknown as string)).toBeUndefined()
  })

  it('returns undefined for opaque token (not a JWT)', () => {
    expect(decodeJwtPayload('opaque-access-token-abc123')).toBeUndefined()
  })

  it('returns undefined for malformed JWT (wrong number of parts)', () => {
    expect(decodeJwtPayload('only.two')).toBeUndefined()
    expect(decodeJwtPayload('one')).toBeUndefined()
    expect(decodeJwtPayload('a.b.c.d')).toBeUndefined()
  })

  it('returns undefined for invalid base64 payload', () => {
    expect(decodeJwtPayload('header.!!!invalid!!!.sig')).toBeUndefined()
  })

  it('returns undefined for non-JSON payload', () => {
    const notJson = `header.${Buffer.from('not json').toString('base64url')}.sig`
    expect(decodeJwtPayload(notJson)).toBeUndefined()
  })

  it('returns undefined for payload that is not an object', () => {
    const arrayPayload = `header.${Buffer.from('["array"]').toString('base64url')}.sig`
    expect(decodeJwtPayload(arrayPayload)).toBeUndefined()

    const nullPayload = `header.${Buffer.from('null').toString('base64url')}.sig`
    expect(decodeJwtPayload(nullPayload)).toBeUndefined()
  })
})

describe('extractRoles', () => {
  it('extracts realm_access.roles', () => {
    expect(extractRoles({ realm_access: { roles: ['Admin', 'User'] } }, 'client')).toEqual([
      'admin',
      'user',
    ])
  })

  it('extracts resource_access[clientId].roles', () => {
    expect(
      extractRoles({ resource_access: { myClient: { roles: ['Editor'] } } }, 'myClient')
    ).toEqual(['editor'])
  })

  it('extracts direct roles claim', () => {
    expect(extractRoles({ roles: ['Viewer'] }, 'client')).toEqual(['viewer'])
  })

  it('combines all role sources', () => {
    const claims = {
      realm_access: { roles: ['realm-role'] },
      resource_access: { app: { roles: ['client-role'] } },
      roles: ['direct-role'],
    }
    expect(extractRoles(claims, 'app')).toEqual(['realm-role', 'client-role', 'direct-role'])
  })

  it('returns empty array for undefined claims', () => {
    expect(extractRoles(undefined, 'client')).toEqual([])
  })

  it('returns empty array for empty claims', () => {
    expect(extractRoles({}, 'client')).toEqual([])
  })

  it('handles missing or undefined role arrays gracefully', () => {
    expect(extractRoles({ realm_access: {} }, 'client')).toEqual([])
    expect(extractRoles({ resource_access: { client: {} } }, 'client')).toEqual([])
  })

  describe('malformed claims', () => {
    it('handles realm_access.roles as object instead of array', () => {
      const claims = { realm_access: { roles: { admin: true } } } as unknown as {
        realm_access: { roles: string[] }
      }
      expect(extractRoles(claims, 'client')).toEqual([])
    })

    it('handles resource_access[clientId].roles as object instead of array', () => {
      const claims = {
        resource_access: { client: { roles: { editor: true } } },
      } as unknown as { resource_access: Record<string, { roles: string[] }> }
      expect(extractRoles(claims, 'client')).toEqual([])
    })

    it('handles direct roles claim as object instead of array', () => {
      const claims = { roles: { viewer: true } } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual([])
    })

    it('filters out null values in roles array', () => {
      const claims = { roles: ['admin', null, 'user'] } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual(['admin', 'user'])
    })

    it('filters out numeric values in roles array', () => {
      const claims = { roles: ['admin', 123, 'user'] } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual(['admin', 'user'])
    })

    it('filters out object values in roles array', () => {
      const claims = { roles: ['admin', { role: 'editor' }, 'user'] } as unknown as {
        roles: string[]
      }
      expect(extractRoles(claims, 'client')).toEqual(['admin', 'user'])
    })

    it('filters out undefined values in roles array', () => {
      const claims = { roles: ['admin', undefined, 'user'] } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual(['admin', 'user'])
    })

    it('handles roles as string instead of array', () => {
      const claims = { roles: 'admin' } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual([])
    })

    it('handles roles as number instead of array', () => {
      const claims = { roles: 42 } as unknown as { roles: string[] }
      expect(extractRoles(claims, 'client')).toEqual([])
    })

    it('handles completely empty array values', () => {
      const claims = { roles: [] }
      expect(extractRoles(claims, 'client')).toEqual([])
    })
  })
})

describe('profileIsAdmin', () => {
  const previous = process.env.KEYCLOAK_ADMIN_ROLES
  beforeAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = 'admin,ssh_admin'
    process.env.KEYCLOAK_ID = 'ssh-admin'
  })
  afterAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = previous
  })

  it('accepts a configured realm role', () => {
    expect(profileIsAdmin({ realm_access: { roles: ['ssh_admin'] } })).toBe(true)
    expect(profileIsAdmin({ realm_access: { roles: ['ADMIN'] } })).toBe(true)
  })

  it('accepts a configured client role', () => {
    expect(profileIsAdmin({ resource_access: { 'ssh-admin': { roles: ['admin'] } } })).toBe(true)
  })

  it('accepts a direct roles claim', () => {
    expect(profileIsAdmin({ roles: ['ssh_admin'] })).toBe(true)
  })

  it('rejects users without an allowed role', () => {
    expect(profileIsAdmin({ realm_access: { roles: ['user'] } })).toBe(false)
    expect(profileIsAdmin({ resource_access: { 'ssh-admin': { roles: ['viewer'] } } })).toBe(false)
    expect(profileIsAdmin({ roles: ['member'] })).toBe(false)
  })

  it('rejects undefined profile', () => {
    expect(profileIsAdmin(undefined)).toBe(false)
  })

  it('rejects empty profile', () => {
    expect(profileIsAdmin({})).toBe(false)
  })
})

describe('isAdmin (combined profile + access token check)', () => {
  const previousRoles = process.env.KEYCLOAK_ADMIN_ROLES
  const previousId = process.env.KEYCLOAK_ID

  beforeAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = 'admin,ssh_admin'
    process.env.KEYCLOAK_ID = 'ssh-admin'
  })

  afterAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = previousRoles
    process.env.KEYCLOAK_ID = previousId
  })

  describe('role extraction from profile (ID token / userinfo)', () => {
    it('accepts realm_access.roles in profile', () => {
      expect(isAdmin({ realm_access: { roles: ['admin'] } }, undefined)).toBe(true)
    })

    it('accepts resource_access[clientId].roles in profile', () => {
      expect(
        isAdmin({ resource_access: { 'ssh-admin': { roles: ['ssh_admin'] } } }, undefined)
      ).toBe(true)
    })

    it('accepts direct roles claim in profile', () => {
      expect(isAdmin({ roles: ['admin'] }, undefined)).toBe(true)
    })
  })

  describe('role extraction from access_token', () => {
    it('accepts realm_access.roles in access token', () => {
      const accessToken = makeJwt({ realm_access: { roles: ['admin'] } })
      expect(isAdmin({}, { access_token: accessToken })).toBe(true)
    })

    it('accepts resource_access[clientId].roles in access token', () => {
      const accessToken = makeJwt({
        resource_access: { 'ssh-admin': { roles: ['ssh_admin'] } },
      })
      expect(isAdmin({}, { access_token: accessToken })).toBe(true)
    })

    it('accepts direct roles claim in access token', () => {
      const accessToken = makeJwt({ roles: ['admin'] })
      expect(isAdmin({}, { access_token: accessToken })).toBe(true)
    })

    it('falls back to access token when profile has no roles', () => {
      // Profile has role-related fields, but no matching admin roles
      const profile = { realm_access: { roles: [] } }
      const accessToken = makeJwt({ realm_access: { roles: ['ssh_admin'] } })
      expect(isAdmin(profile, { access_token: accessToken })).toBe(true)
    })
  })

  describe('malformed and missing tokens', () => {
    it('handles undefined account gracefully', () => {
      expect(isAdmin({}, undefined)).toBe(false)
    })

    it('handles missing access_token gracefully', () => {
      expect(isAdmin({}, {})).toBe(false)
    })

    it('handles opaque (non-JWT) access token gracefully', () => {
      expect(isAdmin({}, { access_token: 'opaque-token-xyz' })).toBe(false)
    })

    it('handles malformed JWT gracefully', () => {
      expect(isAdmin({}, { access_token: 'invalid.jwt' })).toBe(false)
    })

    it('handles invalid base64 in JWT gracefully', () => {
      expect(isAdmin({}, { access_token: 'a.!!!.b' })).toBe(false)
    })

    it('handles non-JSON JWT payload gracefully', () => {
      const badToken = `a.${Buffer.from('not json').toString('base64url')}.b`
      expect(isAdmin({}, { access_token: badToken })).toBe(false)
    })

    it('still works with profile when access token is malformed', () => {
      const profile = { realm_access: { roles: ['admin'] } }
      expect(isAdmin(profile, { access_token: 'malformed' })).toBe(true)
    })

    it('handles malformed realm_access.roles in access token without throwing', () => {
      const accessToken = makeJwt({ realm_access: { roles: { admin: true } } })
      expect(() => isAdmin({}, { access_token: accessToken })).not.toThrow()
      expect(isAdmin({}, { access_token: accessToken })).toBe(false)
    })

    it('handles null values in roles array in access token without throwing', () => {
      const accessToken = makeJwt({ roles: ['admin', null, 'user'] })
      expect(() => isAdmin({}, { access_token: accessToken })).not.toThrow()
      expect(isAdmin({}, { access_token: accessToken })).toBe(true)
    })

    it('handles object values in roles array in access token without throwing', () => {
      const accessToken = makeJwt({ roles: [{ role: 'admin' }, 'ssh_admin'] })
      expect(() => isAdmin({}, { access_token: accessToken })).not.toThrow()
      expect(isAdmin({}, { access_token: accessToken })).toBe(true)
    })

    it('handles malformed profile claims without throwing', () => {
      const profile = { realm_access: { roles: { admin: true } } } as unknown as {
        realm_access: { roles: string[] }
      }
      expect(() => isAdmin(profile, undefined)).not.toThrow()
      expect(isAdmin(profile, undefined)).toBe(false)
    })

    it('handles profile with non-string roles without throwing', () => {
      const profile = { roles: [null, 123, 'admin'] } as unknown as { roles: string[] }
      expect(() => isAdmin(profile, undefined)).not.toThrow()
      expect(isAdmin(profile, undefined)).toBe(true)
    })
  })

  describe('unauthorized users', () => {
    it('rejects user with no roles anywhere', () => {
      expect(isAdmin({}, {})).toBe(false)
      expect(isAdmin(undefined, undefined)).toBe(false)
    })

    it('rejects user with wrong role in profile', () => {
      expect(isAdmin({ realm_access: { roles: ['user', 'viewer'] } }, undefined)).toBe(false)
    })

    it('rejects user with wrong role in access token', () => {
      const accessToken = makeJwt({ realm_access: { roles: ['viewer'] } })
      expect(isAdmin({}, { access_token: accessToken })).toBe(false)
    })

    it('rejects user with wrong role in both profile and access token', () => {
      const profile = { realm_access: { roles: ['viewer'] } }
      const accessToken = makeJwt({ resource_access: { 'ssh-admin': { roles: ['member'] } } })
      expect(isAdmin(profile, { access_token: accessToken })).toBe(false)
    })

    it('rejects when client role is on a different client', () => {
      const accessToken = makeJwt({
        resource_access: { 'other-client': { roles: ['admin'] } },
      })
      expect(isAdmin({}, { access_token: accessToken })).toBe(false)
    })
  })

  describe('priority and combination', () => {
    it('profile roles take precedence (checked first)', () => {
      const profile = { realm_access: { roles: ['admin'] } }
      const accessToken = makeJwt({ realm_access: { roles: ['viewer'] } })
      expect(isAdmin(profile, { access_token: accessToken })).toBe(true)
    })

    it('accepts if either profile OR access token has the role', () => {
      const profile = { realm_access: { roles: ['viewer'] } }
      const accessToken = makeJwt({ realm_access: { roles: ['admin'] } })
      expect(isAdmin(profile, { access_token: accessToken })).toBe(true)
    })
  })
})
