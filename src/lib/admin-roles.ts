type KeycloakClaims = {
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

/**
 * Decode a JWT and extract the payload. Does NOT verify signature since
 * the token was already validated by the OAuth flow. Returns undefined
 * for malformed, opaque, or missing tokens.
 */
export function decodeJwtPayload(token: string | undefined): KeycloakClaims | undefined {
  if (!token || typeof token !== 'string') return undefined
  const parts = token.split('.')
  if (parts.length !== 3) return undefined
  try {
    const payload = Buffer.from(parts[1], 'base64url').toString('utf8')
    const parsed = JSON.parse(payload)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined
    return parsed as KeycloakClaims
  } catch {
    return undefined
  }
}

/**
 * Safely extract string roles from a potentially malformed roles value.
 * Handles cases where roles is not an array or contains non-string values.
 */
function safeRolesArray(roles: unknown): string[] {
  if (!Array.isArray(roles)) return []
  return roles.filter((role): role is string => typeof role === 'string')
}

/**
 * Extract all roles from a claims object (profile or decoded token).
 * Safely handles malformed claims (non-array roles, non-string values).
 */
export function extractRoles(claims: KeycloakClaims | undefined, clientId: string): string[] {
  if (!claims) return []
  return [
    ...safeRolesArray(claims.realm_access?.roles),
    ...safeRolesArray(claims.resource_access?.[clientId]?.roles),
    ...safeRolesArray(claims.roles),
  ].map((role) => role.toLowerCase())
}

/**
 * Check if profile claims contain an allowed admin role.
 * This is the original check for roles in the ID token / userinfo.
 */
export function profileIsAdmin(
  profile: KeycloakClaims | undefined,
  clientId = process.env.KEYCLOAK_ID || ''
): boolean {
  const roles = extractRoles(profile, clientId)
  const allowed = adminRoleNames()
  return roles.some((role) => allowed.includes(role))
}

type OAuthAccount = {
  access_token?: string
}

/**
 * Check if profile OR access token contains an allowed admin role.
 * This supports Keycloak's default token layout where roles are in
 * the access token rather than the ID token.
 */
export function isAdmin(
  profile: KeycloakClaims | undefined,
  account: OAuthAccount | undefined,
  clientId = process.env.KEYCLOAK_ID || ''
): boolean {
  const allowed = adminRoleNames()

  // First check profile (ID token / userinfo claims)
  const profileRoles = extractRoles(profile, clientId)
  if (profileRoles.some((role) => allowed.includes(role))) {
    return true
  }

  // Then check access token claims
  const accessTokenClaims = decodeJwtPayload(account?.access_token)
  const accessTokenRoles = extractRoles(accessTokenClaims, clientId)
  return accessTokenRoles.some((role) => allowed.includes(role))
}
