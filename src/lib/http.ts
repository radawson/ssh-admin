import { NextResponse } from 'next/server'
import { z } from 'zod'

export function noStoreJson(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  })
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

export function parse<T>(schema: z.ZodType<T>, data: unknown): { ok: true; data: T } | { ok: false; response: NextResponse } {
  const result = schema.safeParse(data)
  if (!result.success) {
    return {
      ok: false,
      response: NextResponse.json({ error: result.error.issues.map((issue) => issue.message).join('; ') }, { status: 400 }),
    }
  }
  return { ok: true, data: result.data }
}

export function publicKeyView<T extends { encPrivateKey?: string | null; encPassphrase?: string | null; escrow: boolean }>(key: T) {
  const { encPrivateKey, encPassphrase, ...rest } = key
  return {
    ...rest,
    recoverable: key.escrow && !!encPrivateKey,
    hasPrivate: !!encPrivateKey,
  }
}
