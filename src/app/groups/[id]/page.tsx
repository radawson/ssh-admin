'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Detail = {
  group: {
    id: string
    name: string
    source: string
    description: string | null
    members: { user: { id: string; username: string; unixUsername: string | null } }[]
    grants: { id: string; accountMode: string; remoteUser: string | null; tag: string | null; server: { name: string } | null }[]
  }
}

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>()
  const [data, setData] = useState<Detail | null>(null)
  const [users, setUsers] = useState<{ id: string; username: string }[]>([])
  const [servers, setServers] = useState<{ id: string; name: string }[]>([])
  const [userId, setUserId] = useState('')
  const [grant, setGrant] = useState({ serverId: '', tag: '', accountMode: 'PERSONAL', remoteUser: '' })
  const load = () => api<Detail>(`/api/groups/${params.id}`).then(setData).catch((err) => toast.error(err.message))
  useEffect(() => {
    load()
    api<{ users: { id: string; username: string }[] }>('/api/users').then((d) => setUsers(d.users))
    api<{ servers: { id: string; name: string }[] }>('/api/servers').then((d) => setServers(d.servers))
  }, [params.id])
  if (!data) return <Shell><p>Loading…</p></Shell>
  const readOnly = data.group.source === 'KEYCLOAK'
  const addMember = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api(`/api/groups/${params.id}/members`, { method: 'POST', body: JSON.stringify({ sshUserId: userId }) })
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const removeMember = async (id: string) => {
    try {
      await api(`/api/groups/${params.id}/members/${id}`, { method: 'DELETE' })
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const addGrant = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/grants', {
        method: 'POST',
        body: JSON.stringify({
          groupId: params.id,
          serverId: grant.tag ? undefined : grant.serverId,
          tag: grant.tag || undefined,
          accountMode: grant.accountMode,
          remoteUser: grant.remoteUser,
        }),
      })
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  return (
    <Shell>
      <h1 className="text-2xl font-bold">{data.group.name}</h1>
      {readOnly && <p className="my-3 text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">Membership is synced from Keycloak and is read-only here.</p>}
      <section className="card my-4">
        <h2 className="font-semibold mb-2">Members</h2>
        {data.group.members.map((member) => (
          <p key={member.user.id} className="flex gap-3 py-1">{member.user.username} {member.user.unixUsername ? '' : <span className="text-amber-700">no unix username</span>}
            {!readOnly && <button className="text-red-600" type="button" onClick={() => removeMember(member.user.id)}>Remove</button>}
          </p>
        ))}
        {!readOnly && (
          <form onSubmit={addMember} className="flex gap-2 mt-3">
            <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)} required>
              <option value="">User</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}
            </select>
            <button className="btn btn-secondary" type="submit">Add</button>
          </form>
        )}
      </section>
      <section className="card">
        <h2 className="font-semibold mb-2">Grants</h2>
        {data.group.grants.map((item) => (
          <p key={item.id} className="flex gap-3">{item.server?.name || `tag:${item.tag}`} · {item.accountMode} {item.remoteUser || ''}
            <button className="text-red-600" type="button" onClick={async () => { await api(`/api/grants/${item.id}`, { method: 'DELETE' }); load() }}>Remove</button>
          </p>
        ))}
        <form onSubmit={addGrant} className="grid md:grid-cols-4 gap-2 mt-3">
          <select className="input" value={grant.serverId} onChange={(e) => setGrant({ ...grant, serverId: e.target.value })} required={!grant.tag}>
            <option value="">Server</option>
            {servers.map((server) => <option key={server.id} value={server.id}>{server.name}</option>)}
          </select>
          <select className="input" value={grant.accountMode} onChange={(e) => setGrant({ ...grant, accountMode: e.target.value })}>
            <option value="PERSONAL">Personal</option>
            <option value="SHARED">Shared</option>
          </select>
          <input className="input" placeholder="Or a tag" value={grant.tag} onChange={(e) => setGrant({ ...grant, tag: e.target.value })} />
          <input className="input" placeholder="Shared account" value={grant.remoteUser} onChange={(e) => setGrant({ ...grant, remoteUser: e.target.value })} />
          <button className="btn btn-primary" type="submit">Grant</button>
        </form>
      </section>
    </Shell>
  )
}
