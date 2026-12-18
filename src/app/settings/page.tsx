'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Settings = {
  protectedAccounts: string[]
  revealMaxAuthAge: number
  kek: { source: string; version: number; error?: string }
  runners: { id: string; name: string; lastSeenAt: string | null; revokedAt: string | null }[]
  autoDeployOnExpiry: boolean
  sshCa: string
}

export default function SettingsPage() {
  const [data, setData] = useState<Settings | null>(null)
  useEffect(() => { api<Settings>('/api/settings').then(setData).catch((err) => toast.error(err.message)) }, [])
  if (!data) return <Shell><p>Loading…</p></Shell>
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Settings</h1>
      <div className="grid md:grid-cols-2 gap-4">
        <section className="card">
          <h2 className="font-semibold mb-2">Key encryption</h2>
          <p>Source: {data.kek.source}</p>
          <p>Version: {data.kek.version}</p>
          {data.kek.error && <p className="text-amber-800 text-sm mt-2">{data.kek.error}</p>}
          <p className="text-sm text-gray-500 mt-2">Reveal requires a sign-in newer than {data.revealMaxAuthAge} seconds. SSH certificates are {data.sshCa}.</p>
        </section>
        <section className="card">
          <h2 className="font-semibold mb-2">Protected accounts</h2>
          <p className="text-sm">{data.protectedAccounts.join(', ')}</p>
          <p className="text-sm text-gray-500 mt-2">Auto-deploy on expiry: {data.autoDeployOnExpiry ? 'on' : 'off'}</p>
        </section>
        <section className="card md:col-span-2">
          <h2 className="font-semibold mb-2">Runners</h2>
          {data.runners.map((runner) => <p key={runner.id}>{runner.name} · {runner.lastSeenAt ? new Date(runner.lastSeenAt).toLocaleString() : 'never seen'}{runner.revokedAt ? ' · revoked' : ''}</p>)}
        </section>
      </div>
    </Shell>
  )
}
