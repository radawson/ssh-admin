'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Log = { id: string; action: string; entityType: string; entityId: string | null; ip: string | null; createdAt: string; details: unknown; actor: { name: string } | null }

export default function AuditPage() {
  const [logs, setLogs] = useState<Log[]>([])
  const [action, setAction] = useState('')
  const load = (next = action) => {
    const query = next ? `?action=${encodeURIComponent(next)}` : ''
    api<{ logs: Log[] }>(`/api/audit${query}`).then((d) => setLogs(d.logs)).catch((err) => toast.error(err.message))
  }
  useEffect(() => { load('') }, [])
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Audit log</h1>
      <form className="flex gap-2 mb-4" onSubmit={(event) => { event.preventDefault(); load() }}>
        <input className="input" placeholder="Filter by action" value={action} onChange={(e) => setAction(e.target.value)} />
        <button className="btn btn-secondary" type="submit">Filter</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50"><tr><th className="text-left p-2">When</th><th className="text-left p-2">Action</th><th className="text-left p-2">Actor</th><th className="text-left p-2">Details</th></tr></thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-t border-gray-200 align-top">
                <td className="p-2 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="p-2">{log.action}<div className="text-gray-500">{log.entityType}</div></td>
                <td className="p-2">{log.actor?.name || 'system'}<div className="text-gray-500">{log.ip}</div></td>
                <td className="p-2 font-mono text-xs">{JSON.stringify(log.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  )
}
