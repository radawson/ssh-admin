'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Run = { id: string; source: string; status: string; startedAt: string; warnings: { username: string; reason: string }[]; error: string | null; stats: Record<string, number> }

export default function SyncPage() {
  const [runs, setRuns] = useState<Run[]>([])
  const load = () => api<{ runs: Run[] }>('/api/sync').then((d) => setRuns(d.runs)).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [])
  const run = async (source: 'keycloak' | 'netbox') => {
    try {
      await api(`/api/sync/${source}`, { method: 'POST' })
      toast.success(`${source} sync finished`)
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Sync</h1>
      <div className="flex gap-2 mb-4">
        <button className="btn btn-primary" type="button" onClick={() => run('keycloak')}>Sync from Keycloak</button>
        <button className="btn btn-secondary" type="button" onClick={() => run('netbox')}>Sync from NetBox</button>
      </div>
      <div className="space-y-3">
        {runs.map((run) => (
          <article key={run.id} className="card">
            <p className="font-medium">{run.source} · {run.status} · {new Date(run.startedAt).toLocaleString()}</p>
            <p className="text-sm text-gray-600">{JSON.stringify(run.stats)}</p>
            {run.error && <p className="text-red-600 text-sm">{run.error}</p>}
            {Array.isArray(run.warnings) && run.warnings.map((warning, index) => <p key={index} className="text-sm text-amber-800">{warning.username}: {warning.reason}</p>)}
          </article>
        ))}
      </div>
    </Shell>
  )
}
