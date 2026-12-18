'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type User = { id: string; username: string; displayName: string; unixUsername: string | null; source: string; enabled: boolean; _count: { keys: number } }

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([])
  const [form, setForm] = useState({ username: '', displayName: '', email: '', unixUsername: '' })

  const load = () => api<{ users: User[] }>('/api/users').then((data) => setUsers(data.users)).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [])

  const create = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/users', { method: 'POST', body: JSON.stringify(form) })
      setForm({ username: '', displayName: '', email: '', unixUsername: '' })
      toast.success('User created')
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'failed')
    }
  }

  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Users</h1>
      <form onSubmit={create} className="card mb-6 grid md:grid-cols-4 gap-3">
        <input className="input" placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        <input className="input" placeholder="Display name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
        <input className="input" placeholder="Unix username" value={form.unixUsername} onChange={(e) => setForm({ ...form, unixUsername: e.target.value })} />
        <button className="btn btn-primary" type="submit">Add user</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50"><tr><th className="text-left p-2">User</th><th className="text-left p-2">Unix</th><th className="text-left p-2">Source</th><th className="text-left p-2">Keys</th></tr></thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-t border-gray-200">
                <td className="p-2"><Link className="text-primary-700" href={`/users/${user.id}`}>{user.displayName}</Link><div className="text-gray-500">{user.username}</div></td>
                <td className="p-2">{user.unixUsername || <span className="text-amber-700">unset</span>}</td>
                <td className="p-2">{user.source}{user.enabled ? '' : ' · disabled'}</td>
                <td className="p-2">{user._count.keys}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  )
}
