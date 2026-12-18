'use client'

import { signIn } from 'next-auth/react'

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, { ...options, headers })
  const text = await response.text()
  const data = text ? JSON.parse(text) : {}
  if (response.status === 403 && data.error === 'reauth_required') {
    await signIn('keycloak', { callbackUrl: window.location.pathname }, { max_age: String(data.maxAge || 300), prompt: 'login' })
    throw new Error('Sign in again to reveal secrets')
  }
  if (!response.ok) throw new Error(data.error || response.statusText)
  return data as T
}
