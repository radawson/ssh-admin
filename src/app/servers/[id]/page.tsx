'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type ServerDetail = {
  server: {
    id: string
    name: string
    address: string
    port: number
    source: string
    enabled: boolean
    hostKeyStatus: string
    hostKeys: string[] | null
    pendingHostKeys: string[] | null
    tags: string[]
    grants: { id: string; accountMode: string; remoteUser: string | null; tag: string | null; user: { username: string } | null; group: { name: string } | null }[]
    accounts: { id: string; account: string; desired: string; actual: string; forceLocked: boolean }[]
    installations: { id: string; account: string; desired: string; actual: string; method: string | null; key: { fingerprint: string; publicKey: string } }[]
  }
}

export default function ServerDetailPage() {
  const params = useParams<{ id: string }>()
  const [data, setData] = useState<ServerDetail | null>(null)
  const [snippet, setSnippet] = useState('')
  const load = () => api<ServerDetail>(`/api/servers/${params.id}`).then(setData).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [params.id])
  const showSnippet = async () => {
    try {
      const result = await api<{ text: string }>(`/api/servers/${params.id}/snippet`)
      setSnippet(result.text)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const mark = async () => {
    try {
      await api(`/api/servers/${params.id}/manual`, { method: 'POST' })
      toast.success('Marked as installed manually')
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const scan = async () => {
    try {
      await api('/api/jobs', { method: 'POST', body: JSON.stringify({ type: 'HOSTKEY_SCAN', serverIds: [params.id] }) })
      toast.success('Host key scan queued')
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const approve = async () => {
    try {
      await api(`/api/servers/${params.id}/host-keys`, { method: 'POST' })
      toast.success('Host keys approved')
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const unlock = async (id: string) => {
    try {
      await api(`/api/accounts/${id}/unlock`, { method: 'POST' })
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  if (!data) return <Shell><p>Loading…</p></Shell>
  const server = data.server
  const lines = (value: string[] | null) => Array.isArray(value) ? value : []
  return (
    <Shell>
      <h1 className="text-2xl font-bold">{server.name}</h1>
      <p className="text-gray-500 mb-4">{server.address}:{server.port} · {server.source} · {server.enabled ? 'enabled' : 'disabled'}</p>
      <section className="card mb-4 space-y-2">
        <h2 className="font-semibold">Host keys · {server.hostKeyStatus}</h2>
        <div className="flex gap-2">
          <button className="btn btn-secondary" type="button" onClick={scan}>Scan</button>
          <button className="btn btn-primary" type="button" onClick={approve} disabled={!lines(server.pendingHostKeys).length}>Approve scanned keys</button>
        </div>
        {lines(server.pendingHostKeys).map((line) => <p key={line} className="text-xs font-mono break-all">pending {line}</p>)}
        {lines(server.hostKeys).map((line) => <p key={line} className="text-xs font-mono break-all">approved {line}</p>)}
      </section>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Accounts</h2>
        {server.accounts.map((account) => (
          <p key={account.id} className="flex gap-3 py-1">{account.account} · desired {account.desired} · actual {account.actual} {account.forceLocked ? '· emergency lock' : ''}
            {account.forceLocked && <button className="text-primary-700" type="button" onClick={() => unlock(account.id)}>Unlock</button>}
          </p>
        ))}
      </section>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Keys</h2>
        {server.installations.map((row) => <p key={row.id} className="text-sm py-1">{row.account} · {row.key.fingerprint} · desired {row.desired} · actual {row.actual} · {row.method || 'not applied'}</p>)}
      </section>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Grants</h2>
        {server.grants.map((grant) => <p key={grant.id}>{grant.user?.username || grant.group?.name} · {grant.accountMode} {grant.remoteUser || ''}</p>)}
      </section>
      <section className="card space-y-3">
        <h2 className="font-semibold">Copy and paste</h2>
        <p className="text-sm text-gray-600">Use this when you apply the change by hand instead of the runner.</p>
        <div className="flex gap-2">
          <button className="btn btn-secondary" type="button" onClick={showSnippet}>Show commands</button>
          <button className="btn btn-primary" type="button" onClick={mark}>Mark installed manually</button>
        </div>
        {snippet && <textarea className="input font-mono" rows={16} readOnly value={snippet} />}
      </section>
    </Shell>
  )
}
