import { prisma } from './prisma'
import { reconcile } from './reconcile'
import { planNetbox, type RemoteServer } from './sync-plan'

/**
 * Build the Authorization header value for NetBox API requests.
 *
 * NetBox v1 tokens use the `Token` scheme, while NetBox v2 tokens (`nbt_...`)
 * use the `Bearer` scheme. This function normalizes user input to the correct
 * format, handling cases where users paste values with or without the scheme.
 */
export function buildNetBoxAuthHeader(rawToken: string): string {
  const trimmed = rawToken.trim()
  if (!trimmed) throw new Error('NetBox token cannot be empty')

  const bearerMatch = /^bearer(\s+(.*))?$/i.exec(trimmed)
  if (bearerMatch) {
    const rest = (bearerMatch[2] ?? '').trim()
    if (!rest) throw new Error('NetBox token cannot be empty')
    return `Bearer ${rest}`
  }

  const tokenMatch = /^token(\s+(.*))?$/i.exec(trimmed)
  if (tokenMatch) {
    const rest = (tokenMatch[2] ?? '').trim()
    if (!rest) throw new Error('NetBox token cannot be empty')
    if (rest.startsWith('nbt_')) {
      return `Bearer ${rest}`
    }
    return `Token ${rest}`
  }

  if (trimmed.startsWith('nbt_')) {
    return `Bearer ${trimmed}`
  }

  return `Token ${trimmed}`
}

type NetboxList = {
  next?: string | null
  results?: {
    id: number
    name: string
    status?: { value?: string }
    primary_ip?: { address?: string } | null
    primary_ip4?: { address?: string } | null
  }[]
}

function addressOf(record: { primary_ip?: { address?: string } | null; primary_ip4?: { address?: string } | null }): string | null {
  const raw = record.primary_ip?.address || record.primary_ip4?.address
  if (!raw) return null
  return raw.split('/')[0]?.trim() || null
}

async function list(start: string, token: string): Promise<RemoteServer[]> {
  const servers: RemoteServer[] = []
  let url: string | null = start
  const kind = start.includes('/virtualization/') ? 'virt' : 'dcim'
  const authHeader = buildNetBoxAuthHeader(token)
  while (url) {
    const response = await fetch(url, {
      headers: { Authorization: authHeader, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok) throw new Error(`NetBox request failed (${response.status})`)
    const body = (await response.json()) as NetboxList
    for (const record of body.results || []) {
      const address = addressOf(record)
      if (!address) continue
      const status = record.status?.value || 'active'
      servers.push({
        netboxId: `${kind}:${record.id}`,
        name: record.name,
        address,
        enabled: status === 'active' || status === 'staged',
      })
    }
    url = body.next || null
  }
  return servers
}

export async function syncNetbox(): Promise<{ id: string }> {
  const base = process.env.NETBOX_URL?.replace(/\/$/, '')
  const token = process.env.NETBOX_TOKEN
  if (!base || !token) throw new Error('NetBox is not configured')
  const filter = process.env.NETBOX_FILTER ? `?${process.env.NETBOX_FILTER.replace(/^\?/, '')}` : ''
  const run = await prisma.syncRun.create({ data: { source: 'NETBOX', status: 'RUNNING', stats: {}, warnings: [] } })
  try {
    const remote = [
      ...(await list(`${base}/api/dcim/devices/${filter}`, token)),
      ...(await list(`${base}/api/virtualization/virtual-machines/${filter}`, token)),
    ]
    const existing = await prisma.server.findMany()
    const plan = planNetbox({ remote, existing })
    for (const server of plan.upserts) {
      const current = existing.find((item) => item.netboxId === server.netboxId)
      if (current) {
        await prisma.server.update({
          where: { id: current.id },
          data: { name: server.name, address: server.address, enabled: server.enabled },
        })
      } else {
        await prisma.server.create({
          data: {
            name: server.name,
            address: server.address,
            enabled: server.enabled,
            source: 'NETBOX',
            netboxId: server.netboxId,
          },
        })
      }
    }
    if (plan.disableIds.length) {
      await prisma.server.updateMany({ where: { id: { in: plan.disableIds } }, data: { enabled: false } })
    }
    await reconcile()
    await prisma.syncRun.update({
      where: { id: run.id },
      data: {
        status: 'SUCCEEDED',
        stats: { upserted: plan.upserts.length, disabled: plan.disableIds.length },
        warnings: plan.warnings,
        finishedAt: new Date(),
      },
    })
    return { id: run.id }
  } catch (error) {
    await prisma.syncRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', error: error instanceof Error ? error.message : 'sync failed', finishedAt: new Date() },
    })
    throw error
  }
}
