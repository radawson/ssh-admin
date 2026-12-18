import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from './auth'
import { adminRouteDecision, authIsRecent, isBearer, revealMaxAge } from './authz'
import { prisma } from './prisma'

export type AdminSession = {
  user: { id: string; email: string; name: string; role: 'ADMIN' }
  authTime?: number
}

export async function requireAdmin(request?: Request): Promise<AdminSession | null> {
  if (request && adminRouteDecision({ hasSession: true, bearer: isBearer(request.headers.get('authorization')) }) === 'reject') {
    return null
  }
  const session = await getServerSession(authOptions)
  if (!session?.user?.id || session.user.role !== 'ADMIN') return null
  const admin = await prisma.adminUser.findUnique({ where: { id: session.user.id }, select: { id: true, email: true, name: true } })
  if (!admin) return null
  return { user: { id: admin.id, email: admin.email, name: admin.name, role: 'ADMIN' }, authTime: session.authTime }
}

export async function guardAdmin(request: Request): Promise<{ session: AdminSession } | { error: NextResponse }> {
  if (isBearer(request.headers.get('authorization'))) {
    return { error: NextResponse.json({ error: 'runner tokens cannot call admin routes' }, { status: 401 }) }
  }
  const session = await requireAdmin()
  if (!session) return { error: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  return { session }
}

export function recentAuthError(session: AdminSession): NextResponse | null {
  if (authIsRecent(session.authTime, Date.now(), revealMaxAge())) return null
  return NextResponse.json({ error: 'reauth_required', maxAge: revealMaxAge() }, { status: 403 })
}
