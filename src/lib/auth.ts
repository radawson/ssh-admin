import type { NextAuthOptions } from 'next-auth'
import KeycloakProvider from 'next-auth/providers/keycloak'
import { isAdmin, profileIsAdmin } from './admin-roles'
import { prisma } from './prisma'

type KeycloakProfile = {
  sub?: string
  email?: string
  name?: string
  preferred_username?: string
  auth_time?: number
  realm_access?: { roles?: string[] }
  resource_access?: Record<string, { roles?: string[] }>
  roles?: string[]
}

export { isAdmin, profileIsAdmin } from './admin-roles'

export const authOptions: NextAuthOptions = {
  providers: [
    KeycloakProvider({
      clientId: process.env.KEYCLOAK_ID || 'missing',
      clientSecret: process.env.KEYCLOAK_SECRET || 'missing',
      issuer: process.env.KEYCLOAK_ISSUER,
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'keycloak') return false
      const kc = profile as KeycloakProfile | undefined
      if (!isAdmin(kc, account)) return false
      const id = user.id || kc?.sub
      const email = user.email || kc?.email
      if (!id || !email) return false
      const name = user.name || kc?.name || kc?.preferred_username || email
      await prisma.adminUser.upsert({
        where: { id },
        create: { id, email, name, lastLoginAt: new Date() },
        update: { email, name, lastLoginAt: new Date() },
      })
      return true
    },
    async jwt({ token, user, profile }) {
      if (user) {
        token.id = user.id
        token.role = 'ADMIN'
        const authTime = (profile as KeycloakProfile | undefined)?.auth_time
        token.authTime = typeof authTime === 'number' ? authTime : Math.floor(Date.now() / 1000)
      }
      return token
    },
    async session({ session, token }) {
      session.user = {
        id: token.id,
        email: session.user?.email || '',
        name: session.user?.name || '',
        role: 'ADMIN',
      }
      session.authTime = token.authTime
      return session
    },
  },
  pages: { signIn: '/login' },
  session: { strategy: 'jwt' },
  secret: process.env.NEXTAUTH_SECRET,
}
