import { NextResponse } from 'next/server'
import { audit, clientIp } from '@/lib/audit'
import { syncKeycloak } from '@/lib/keycloak-sync'
import { guardAdmin } from '@/lib/session'

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  try {
    const result = await syncKeycloak()
    await audit({ actorId: guard.session.user.id, action: 'sync.keycloak', entityType: 'SyncRun', entityId: result.id, ip: clientIp(request) })
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'sync failed' }, { status: 502 })
  }
}
