'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Server = { id: string; name: string; address: string; port: number; source: string; enabled: boolean; hostKeyStatus: string; tags: string[] }

export default function ServersPage() {
  const [servers, setServers] = useState<Server[]>([])
  const [form, setForm] = useState({ name: '', address: '', port: '22', tags: '' })
  const load = () => api<{ servers: Server[] }>('/api/servers').then((d) => setServers(d.servers)).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [])
  const create = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/servers', { method: 'POST', body: JSON.stringify({ name: form.name, address: form.address, port: Number(form.port), tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }) })
      setForm({ name: '', address: '', port: '22', tags: '' })
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Servers</h1>
      <form onSubmit={create} className="card mb-4 grid md:grid-cols-5 gap-2">
        <input className="input" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className="input" placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
        <input className="input" placeholder="Port" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} />
        <input className="input" placeholder="Tags, comma separated" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
        <button className="btn btn-primary" type="submit">Add server</button>
      </form>
      <div className="card">
        {servers.map((server) => (
          <p key={server.id} className="py-1">
            <Link className="text-primary-700" href={`/servers/${server.id}`}>{server.name}</Link> · {server.address}:{server.port} · {server.source} · host keys {server.hostKeyStatus}{server.enabled ? '' : ' · disabled'}
          </p>
        ))}
      </div>
    </Shell>
  )
}
