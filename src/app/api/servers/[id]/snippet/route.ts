import { NextResponse } from 'next/server'
import { manualForServer } from '@/lib/server-view'
import { guardAdmin } from '@/lib/session'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const { id } = await context.params
  const snippet = await manualForServer(id)
  if (!snippet) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(snippet)
}
