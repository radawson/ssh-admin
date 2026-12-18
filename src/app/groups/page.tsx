'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type Group = { id: string; name: string; source: string; _count: { members: number; grants: number } }

export default function GroupsPage() {
  const [groups, setGroups] = useState<Group[]>([])
  const [name, setName] = useState('')
  const load = () => api<{ groups: Group[] }>('/api/groups').then((d) => setGroups(d.groups)).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [])
  const create = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/groups', { method: 'POST', body: JSON.stringify({ name }) })
      setName('')
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'failed')
    }
  }
  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Groups</h1>
      <p className="text-gray-600 mb-4">Groups bundle users for server grants. Keys always belong to one user.</p>
      <form onSubmit={create} className="card mb-4 flex gap-3">
        <input className="input" placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn btn-primary" type="submit">Add group</button>
      </form>
      <div className="card">
        {groups.map((group) => (
          <p key={group.id} className="py-1"><Link className="text-primary-700" href={`/groups/${group.id}`}>{group.name}</Link> · {group.source} · {group._count.members} members · {group._count.grants} grants</p>
        ))}
      </div>
    </Shell>
  )
}
