'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Shell from '@/components/Shell'
import { api } from '@/lib/browser'

type KeyDetail = {
  key: {
    id: string
    fingerprint: string
    publicKey: string
    comment: string
    status: string
    escrow: boolean
    recoverable: boolean
    hasPassphrase: boolean
    expiresAt: string | null
    user: { username: string }
    installations: { id: string; account: string; desired: string; actual: string; server: { name: string } }[]
  }
}
type Preview = {
  preview: {
    personal: { serverId: string; serverName: string; account: string; remainsPresent: boolean }[]
    shared: { serverId: string; serverName: string; account: string }[]
  }
}

export default function KeyDetailPage() {
  const params = useParams<{ id: string }>()
  const [data, setData] = useState<KeyDetail | null>(null)
  const [preview, setPreview] = useState<Preview['preview'] | null>(null)
  const [emergency, setEmergency] = useState(false)
  const [terminate, setTerminate] = useState(true)
  const [revealed, setRevealed] = useState<{ privateKey: string; passphrase: string | null } | null>(null)
  const load = () => api<KeyDetail>(`/api/keys/${params.id}`).then(setData).catch((err) => toast.error(err.message))
  useEffect(() => { load() }, [params.id])

  const openRevoke = async () => {
    try {
      const result = await api<Preview>(`/api/keys/${params.id}/revoke-preview`)
      setPreview(result.preview)
      setEmergency(false)
      setTerminate(true)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const revoke = async () => {
    try {
      await api(`/api/keys/${params.id}/revoke`, { method: 'POST', body: JSON.stringify({ emergencyLock: emergency, terminateSessions: terminate }) })
      toast.success('Key revoked')
      setPreview(null)
      load()
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const reveal = async () => {
    try {
      const result = await api<{ privateKey: string; passphrase: string | null }>(`/api/keys/${params.id}/reveal`, { method: 'POST' })
      setRevealed(result)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'failed') }
  }
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast.success('Copied')
  }
  if (!data) return <Shell><p>Loading…</p></Shell>
  const key = data.key
  const stays = preview?.personal.filter((row) => row.remainsPresent) || []
  const locks = preview?.personal.filter((row) => !row.remainsPresent) || []
  return (
    <Shell>
      <h1 className="text-2xl font-bold">{key.fingerprint}</h1>
      <p className="text-gray-500 mb-4">{key.user.username} · {key.comment} · {key.status}</p>
      <section className="card mb-4">
        <div className="flex justify-between gap-3 mb-2"><h2 className="font-semibold">Public key</h2><button className="btn btn-secondary" type="button" onClick={() => copy(key.publicKey)}>Copy</button></div>
        <pre className="text-xs overflow-x-auto whitespace-pre-wrap">{key.publicKey}</pre>
      </section>
      {key.recoverable && (
        <section className="card mb-4 space-y-3">
          <h2 className="font-semibold">Recover private key</h2>
          <p className="text-sm text-gray-600">Requires a recent Keycloak sign-in. The reveal is written to the audit log and syslog.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" type="button" onClick={reveal}>Reveal</button>
            <a className="btn btn-secondary" href={`/api/keys/${key.id}/download?format=openssh`}>Download OpenSSH</a>
            <a className="btn btn-secondary" href={`/api/keys/${key.id}/download?format=ppk`}>Download .ppk</a>
          </div>
          {revealed && (
            <div>
              <pre className="text-xs overflow-x-auto bg-gray-50 p-3 rounded">{revealed.privateKey}</pre>
              <p className="mt-2 text-sm">Passphrase: {revealed.passphrase || '(none)'}</p>
            </div>
          )}
        </section>
      )}
      <section className="card mb-4">
        <h2 className="font-semibold mb-2">Installed on</h2>
        {key.installations.map((row) => <p key={row.id}>{row.server.name} / {row.account} · desired {row.desired} · actual {row.actual}</p>)}
      </section>
      {key.status !== 'REVOKED' && <button className="btn btn-danger" type="button" onClick={openRevoke}>Revoke key</button>}
      {preview && (
        <div className="card mt-4 space-y-3">
          <h2 className="font-semibold">Revoke this key?</h2>
          {stays.length > 0 && (
            <>
              <p>This removes the key from authorized_keys. Open SSH sessions that used it keep running.</p>
              <p className="text-sm text-gray-600">{stays.map((row) => `${row.serverName}/${row.account}`).join(', ')}</p>
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={emergency} onChange={(e) => setEmergency(e.target.checked)} /> Emergency: lock this user&apos;s personal accounts on the affected hosts and end their sessions</label>
            </>
          )}
          {locks.length > 0 && (
            <>
              <p>This revoke locks personal accounts that have no remaining access. Active sessions on those accounts can be ended.</p>
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={terminate} onChange={(e) => setTerminate(e.target.checked)} /> Terminate active sessions</label>
            </>
          )}
          {(preview.shared.length > 0) && <p className="text-sm">Sessions on shared accounts are not affected: {preview.shared.map((row) => `${row.serverName}/${row.account}`).join(', ')}.</p>}
          <div className="flex gap-2">
            <button className="btn btn-danger" type="button" onClick={revoke}>Revoke</button>
            <button className="btn btn-secondary" type="button" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}
    </Shell>
  )
}
