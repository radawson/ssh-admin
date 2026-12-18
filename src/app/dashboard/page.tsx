'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Dashboard = {
  counts: { users: number; groups: number; keys: number; servers: number; activeKeys: number }
  expiring: { id: string; fingerprint: string; expiresAt: string }[]
  failed: { id: string; account: string; server: string; fingerprint: string }[]
  pending: number
  recentAudit: { id: string; action: string; createdAt: string; actor: { name: string } | null }[]
}

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api<Dashboard>('/api/dashboard').then(setData).catch((err) => setError(err.message))
  }, [])
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Dashboard</h1>
      {error && <p className="text-red-600 mb-4">{error}</p>}
      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              ['Users', data.counts.users],
              ['Groups', data.counts.groups],
              ['Keys', data.counts.activeKeys],
              ['Servers', data.counts.servers],
              ['Pending changes', data.pending],
            ].map(([label, value]) => (
              <div key={label} className="card p-4">
                <p className="text-sm text-gray-500">{label}</p>
                <p className="text-2xl font-semibold">{value}</p>
              </div>
            ))}
          </div>
          <section className="card">
            <h2 className="font-semibold mb-2">Keys expiring soon</h2>
            {data.expiring.length === 0 && <p className="text-gray-500">None.</p>}
            {data.expiring.map((key) => (
              <p key={key.id}>
                <Link className="text-primary-700" href={`/keys/${key.id}`}>{key.fingerprint}</Link> · {new Date(key.expiresAt).toLocaleDateString()}
              </p>
            ))}
          </section>
          <section className="card">
            <h2 className="font-semibold mb-2">Failed installs</h2>
            {data.failed.length === 0 && <p className="text-gray-500">None.</p>}
            {data.failed.map((row) => (
              <p key={row.id}>{row.server} / {row.account} · {row.fingerprint}</p>
            ))}
          </section>
          <section className="card">
            <h2 className="font-semibold mb-2">Recent audit</h2>
            {data.recentAudit.map((row) => (
              <p key={row.id} className="text-sm">{new Date(row.createdAt).toLocaleString()} · {row.action} · {row.actor?.name || 'system'}</p>
            ))}
          </section>
        </div>
      )}
    </Shell>
  )
}
