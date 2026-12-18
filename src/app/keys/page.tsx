'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type KeyRow = { id: string; fingerprint: string; status: string; escrow: boolean; comment: string; user: { username: string } }
type User = { id: string; username: string }

function KeysPageInner() {
  const params = useSearchParams()
  const [keys, setKeys] = useState<KeyRow[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [form, setForm] = useState({ sshUserId: params.get('user') || '', comment: '', passphrase: '', escrow: true, publicKey: '' })
  const [oneTime, setOneTime] = useState<{ id: string; token: string } | null>(null)
  const load = () => api<{ keys: KeyRow[] }>('/api/keys').then((d) => setKeys(d.keys)).catch((err) => toast.error(err.message))
  useEffect(() => { load(); api<{ users: User[] }>('/api/users').then((d) => setUsers(d.users)) }, [])

  const generate = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const result = await api<{ key: { id: string }; oneTime: { id: string; token: string } | null }>('/api/keys/generate', {
        method: 'POST',
        body: JSON.stringify({ sshUserId: form.sshUserId, comment: form.comment || undefined, passphrase: form.passphrase || undefined, escrow: form.escrow }),
      })
      setOneTime(result.oneTime)
      toast.success('Key generated')
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const importKey = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api('/api/keys/import', { method: 'POST', body: JSON.stringify({ sshUserId: form.sshUserId, publicKey: form.publicKey }) })
      toast.success('Public key imported')
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }

  return (
    <Shell>
      <h1 className="text-2xl font-bold mb-4">Keys</h1>
      <form onSubmit={generate} className="card mb-4 grid md:grid-cols-2 gap-3">
        <select className="input" value={form.sshUserId} onChange={(e) => setForm({ ...form, sshUserId: e.target.value })} required>
          <option value="">User</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}
        </select>
        <input className="input" placeholder="Comment" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
        <input className="input" type="password" placeholder="Passphrase (optional)" value={form.passphrase} onChange={(e) => setForm({ ...form, passphrase: e.target.value })} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.escrow} onChange={(e) => setForm({ ...form, escrow: e.target.checked })} /> Keep a recoverable copy (escrow)</label>
        <button className="btn btn-primary" type="submit">Generate ed25519 key</button>
      </form>
      {oneTime && (
        <div className="card mb-4 border-amber-300">
          <p className="font-medium">One-time download. This link works once, for 15 minutes, and only while you are signed in.</p>
          <a className="text-primary-700" href={`/api/keys/one-time/${oneTime.id}?token=${encodeURIComponent(oneTime.token)}&format=openssh`}>Download OpenSSH key</a>
          <span> · </span>
          <a className="text-primary-700" href={`/api/keys/one-time/${oneTime.id}?token=${encodeURIComponent(oneTime.token)}&format=ppk`}>Download PuTTY .ppk</a>
          <p className="text-sm text-gray-500 mt-2">Choose one format. The other copy is deleted after the first download.</p>
        </div>
      )}
      <form onSubmit={importKey} className="card mb-4 space-y-3">
        <textarea className="input font-mono" rows={3} placeholder="ssh-ed25519 AAAA... comment" value={form.publicKey} onChange={(e) => setForm({ ...form, publicKey: e.target.value })} />
        <button className="btn btn-secondary" type="submit">Import public key</button>
      </form>
      <div className="card">
        {keys.map((key) => (
          <p key={key.id} className="py-1"><Link className="text-primary-700" href={`/keys/${key.id}`}>{key.fingerprint}</Link> · {key.user.username} · {key.status}{key.escrow ? ' · escrowed' : ''}</p>
        ))}
      </div>
    </Shell>
  )
}

export default function KeysPage() {
  return <Suspense><KeysPageInner /></Suspense>
}
