'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Detail = {
  user: {
    id: string
    username: string
    displayName: string
    email: string | null
    unixUsername: string | null
    source: string
    enabled: boolean
    keys: { id: string; fingerprint: string; status: string; comment: string }[]
    memberships: { group: { id: string; name: string; source: string } }[]
    grants: { id: string; accountMode: string; remoteUser: string | null; tag: string | null; server: { name: string } | null }[]
  }
}

export default function UserDetailPage() {
  const params = useParams<{ id: string }>()
  const [data, setData] = useState<Detail | null>(null)
  const [unix, setUnix] = useState('')
  const [servers, setServers] = useState<{ id: string; name: string }[]>([])
  const [groups, setGroups] = useState<{ id: string; name: string; source: string }[]>([])
  const [grant, setGrant] = useState({ serverId: '', tag: '', accountMode: 'PERSONAL', remoteUser: '' })

  const load = () => api<Detail>(`/api/users/${params.id}`).then((next) => { setData(next); setUnix(next.user.unixUsername || '') }).catch((err) => toast.error(err.message))
  useEffect(() => {
    load()
    api<{ servers: { id: string; name: string }[] }>('/api/servers').then((d) => setServers(d.servers))
    api<{ groups: { id: string; name: string; source: string }[] }>('/api/groups').then((d) => setGroups(d.groups))
  }, [params.id])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api(`/api/users/${params.id}`, { method: 'PATCH', body: JSON.stringify({ unixUsername: unix }) })
      toast.success('Saved')
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'failed')
    }
  }

  const addGrant = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/grants', {
        method: 'POST',
        body: JSON.stringify({
          sshUserId: params.id,
          serverId: grant.tag ? undefined : grant.serverId,
          tag: grant.tag || undefined,
          accountMode: grant.accountMode,
          remoteUser: grant.remoteUser,
        }),
      })
      toast.success('Grant added')
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'failed')
    }
  }

  const addGroup = async (groupId: string) => {
    try {
      await api(`/api/groups/${groupId}/members`, { method: 'POST', body: JSON.stringify({ sshUserId: params.id }) })
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'failed')
    }
  }

  if (!data) return <Shell><p>Loading…</p></Shell>
  const user = data.user
  return (
    <Shell>
      <h1 className="text-2xl font-bold">{user.displayName}</h1>
      <p className="text-gray-500 mb-4">{user.username} · {user.source} · {user.enabled ? 'enabled' : 'disabled'}</p>
      {!user.unixUsername && <p className="mb-4 text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">No unix username. Personal grants are refused until one is set. Shared grants still work.</p>}
      <form onSubmit={save} className="card mb-4 flex gap-3 items-end">
        <label className="flex-1 text-sm">Unix username
          <input className="input mt-1" value={unix} onChange={(e) => setUnix(e.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit">Save</button>
      </form>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Keys</h2>
        {user.keys.map((key) => <p key={key.id}><Link className="text-primary-700" href={`/keys/${key.id}`}>{key.fingerprint}</Link> · {key.status}</p>)}
        <Link className="btn btn-secondary inline-block mt-3" href={`/keys?user=${user.id}`}>New key</Link>
      </section>
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Groups</h2>
        {user.memberships.map((member) => <p key={member.group.id}>{member.group.name} · {member.group.source}</p>)}
        <div className="flex gap-2 mt-3">
          <select className="input" id="group-add" defaultValue="">
            <option value="" disabled>Add to manual group</option>
            {groups.filter((group) => group.source === 'MANUAL').map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
          <button className="btn btn-secondary" type="button" onClick={() => addGroup((document.getElementById('group-add') as HTMLSelectElement).value)}>Add</button>
        </div>
      </section>
      <section className="card">
        <h2 className="font-semibold mb-2">Grants</h2>
        {user.grants.map((item) => <p key={item.id}>{item.server?.name || `tag:${item.tag}`} · {item.accountMode} {item.remoteUser || ''}</p>)}
        <form onSubmit={addGrant} className="grid md:grid-cols-4 gap-2 mt-3">
          <select className="input" value={grant.serverId} onChange={(e) => setGrant({ ...grant, serverId: e.target.value })} required={!grant.tag}>
            <option value="">Server</option>
            {servers.map((server) => <option key={server.id} value={server.id}>{server.name}</option>)}
          </select>
          <select className="input" value={grant.accountMode} onChange={(e) => setGrant({ ...grant, accountMode: e.target.value })}>
            <option value="PERSONAL">Personal account</option>
            <option value="SHARED">Shared account</option>
          </select>
          <input className="input" placeholder="Or a tag, instead of a server" value={grant.tag} onChange={(e) => setGrant({ ...grant, tag: e.target.value })} />
          <input className="input" placeholder="Shared account name" value={grant.remoteUser} onChange={(e) => setGrant({ ...grant, remoteUser: e.target.value })} />
          <button className="btn btn-primary" type="submit">Grant</button>
        </form>
      </section>
    </Shell>
  )
}
