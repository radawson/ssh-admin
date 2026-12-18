import { NextResponse } from 'next/server'
import { secretEquals } from '@/lib/authz'
import { runMaintenance } from '@/lib/maintenance'

export async function POST(request: Request) {
  const expected = process.env.MAINTENANCE_SECRET || ''
  const provided = request.headers.get('x-maintenance-secret') || ''
  if (!expected || !secretEquals(provided, expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  const result = await runMaintenance()
  return NextResponse.json(result)
}
