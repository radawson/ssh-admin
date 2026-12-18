'use client'

import { FormEvent, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Server = { id: string; name: string; enabled: boolean }
type Job = { id: string; type: string; status: string; createdAt: string; error: string | null; log?: string; results?: unknown; claimedBy: { name: string } | null }
type Runner = { id: string; name: string; lastSeenAt: string | null; revokedAt: string | null }

export default function DeployPage() {
  const [servers, setServers] = useState<Server[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [active, setActive] = useState<Job | null>(null)
  const [runners, setRunners] = useState<Runner[]>([])
  const [runnerName, setRunnerName] = useState('')
  const [token, setToken] = useState('')
  const [terminate, setTerminate] = useState(true)

  const load = async () => {
    const [serverData, jobData, runnerData] = await Promise.all([
      api<{ servers: Server[] }>('/api/servers'),
      api<{ jobs: Job[] }>('/api/jobs'),
      api<{ runners: Runner[] }>('/api/runners'),
    ])
    setServers(serverData.servers)
    setJobs(jobData.jobs)
    setRunners(runnerData.runners)
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the queue when the page opens
    void load().catch((err: Error) => toast.error(err.message))
  }, [])
  const activeId = active?.id
  const activeStatus = active?.status
  useEffect(() => {
    if (!activeId || activeStatus === 'SUCCEEDED' || activeStatus === 'FAILED') return
    const timer = setInterval(() => {
      api<{ job: Job }>(`/api/jobs/${activeId}`).then((data) => setActive(data.job)).catch(() => undefined)
    }, 2000)
    return () => clearInterval(timer)
  }, [activeId, activeStatus])

  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const queue = async (type: 'CHECK' | 'APPLY' | 'HOSTKEY_SCAN') => {
    try {
      const result = await api<{ job: Job }>('/api/jobs', { method: 'POST', body: JSON.stringify({ type, serverIds: selected, terminateSessions: terminate }) })
      setActive(result.job)
      toast.success(`${type} queued`)
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const createRunner = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const result = await api<{ token: string }>('/api/runners', { method: 'POST', body: JSON.stringify({ name: runnerName }) })
      setToken(result.token)
      setRunnerName('')
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const download = () => {
    fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serverIds: selected, terminateSessions: terminate }) })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'export failed')
        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'ssh-admin-export.zip'
        link.click()
        URL.revokeObjectURL(url)
      })
      .catch((err) => toast.error(err.message))
  }

  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Deploy</h1>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Runners</h2>
        {runners.map((runner) => <p key={runner.id}>{runner.name} · last seen {runner.lastSeenAt ? new Date(runner.lastSeenAt).toLocaleString() : 'never'}{runner.revokedAt ? ' · revoked' : ''}</p>)}
        <form onSubmit={createRunner} className="flex gap-2 mt-3">
          <input className="input" placeholder="Runner name" value={runnerName} onChange={(e) => setRunnerName(e.target.value)} required />
          <button className="btn btn-secondary" type="submit">Create token</button>
        </form>
        {token && <p className="mt-3 text-sm break-all">Token, shown once: <code>{token}</code></p>}
      </section>
      <section className="card mb-4 space-y-3">
        <h2 className="font-semibold">Servers</h2>
        {servers.filter((server) => server.enabled).map((server) => (
          <label key={server.id} className="flex gap-2"><input type="checkbox" checked={selected.includes(server.id)} onChange={() => toggle(server.id)} />{server.name}</label>
        ))}
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={terminate} onChange={(e) => setTerminate(e.target.checked)} /> Terminate sessions for personal accounts being locked</label>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" type="button" disabled={!selected.length} onClick={() => queue('CHECK')}>Preview changes</button>
          <button className="btn btn-primary" type="button" disabled={!selected.length} onClick={() => queue('APPLY')}>Apply</button>
          <button className="btn btn-secondary" type="button" disabled={!selected.length} onClick={() => queue('HOSTKEY_SCAN')}>Scan host keys</button>
          <button className="btn btn-secondary" type="button" disabled={!selected.length} onClick={download}>Export zip</button>
        </div>
      </section>
      {active && (
        <section className="card mb-4">
          <h2 className="font-semibold">{active.type} · {active.status}</h2>
          {active.error && <p className="text-red-600">{active.error}</p>}
          <pre className="text-xs overflow-x-auto whitespace-pre-wrap mt-2 max-h-96">{active.log}</pre>
        </section>
      )}
      <section className="card">
        <h2 className="font-semibold mb-2">Recent jobs</h2>
        {jobs.map((job) => <button key={job.id} className="block text-left text-primary-700 py-1" type="button" onClick={() => api<{ job: Job }>(`/api/jobs/${job.id}`).then((d) => setActive(d.job))}>{new Date(job.createdAt).toLocaleString()} · {job.type} · {job.status}</button>)}
      </section>
    </Shell>
  )
}
