import { profileIsAdmin } from './admin-roles'

describe('admin role gate', () => {
  const previous = process.env.KEYCLOAK_ADMIN_ROLES
  beforeAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = 'admin,ssh_admin'
    process.env.KEYCLOAK_ID = 'ssh-admin'
  })
  afterAll(() => {
    process.env.KEYCLOAK_ADMIN_ROLES = previous
  })

  it('accepts a configured realm or client role and rejects everyone else', () => {
    expect(profileIsAdmin({ realm_access: { roles: ['ssh_admin'] } })).toBe(true)
    expect(profileIsAdmin({ resource_access: { 'ssh-admin': { roles: ['admin'] } } })).toBe(true)
    expect(profileIsAdmin({ realm_access: { roles: ['user'] } })).toBe(false)
  })
})
