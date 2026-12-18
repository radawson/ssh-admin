type KeycloakProfile = {
  realm_access?: { roles?: string[] }
  resource_access?: Record<string, { roles?: string[] }>
  roles?: string[]
}

export function adminRoleNames(raw = process.env.KEYCLOAK_ADMIN_ROLES): string[] {
  return (raw || 'admin,ssh_admin')
    .split(',')
    .map((role) => role.trim().toLowerCase())
    .filter(Boolean)
}

export function profileIsAdmin(profile: KeycloakProfile | undefined, clientId = process.env.KEYCLOAK_ID || ''): boolean {
  if (!profile) return false
  const roles = [
    ...(profile.realm_access?.roles || []),
    ...(profile.resource_access?.[clientId]?.roles || []),
    ...(profile.roles || []),
  ].map((role) => role.toLowerCase())
  const allowed = adminRoleNames()
  return roles.some((role) => allowed.includes(role))
}
