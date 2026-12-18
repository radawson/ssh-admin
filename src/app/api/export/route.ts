import { NextResponse } from 'next/server'
import { z } from 'zod'
import { secretDownloadHeaders } from '@/lib/authz'
import { bundleExport } from '@/lib/export-bundle'
import { parse, readJson } from '@/lib/http'
import { buildApplyPayload } from '@/lib/jobs'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/session'

export async function POST(request: Request) {
  const guard = await guardAdmin(request)
  if ('error' in guard) return guard.error
  const body = parse(z.object({ serverIds: z.array(z.string().uuid()).min(1), terminateSessions: z.boolean().optional() }), await readJson(request))
  if (!body.ok) return body.response
  const servers = await prisma.server.findMany({ where: { id: { in: body.data.serverIds }, enabled: true } })
  const [accounts, installs] = await Promise.all([
    prisma.accountState.findMany({ where: { serverId: { in: servers.map((server) => server.id) } } }),
    prisma.keyInstallation.findMany({ where: { serverId: { in: servers.map((server) => server.id) } }, include: { key: true } }),
  ])
  const payload = buildApplyPayload({
    servers: servers.map((server) => ({
      id: server.id,
      name: server.name,
      address: server.address,
      port: server.port,
      hostKeys: Array.isArray(server.hostKeys) ? (server.hostKeys as string[]) : [],
      enabled: true,
    })),
    accounts: accounts.map((account) => ({ serverId: account.serverId, account: account.account, desired: account.desired })),
    installations: installs.map((install) => ({
      serverId: install.serverId,
      account: install.account,
      desired: install.desired,
      publicKey: install.key.publicKey,
    })),
    serverIds: servers.map((server) => server.id),
    terminateSessions: body.data.terminateSessions !== false,
  })
  const zip = bundleExport(payload)
  return new NextResponse(new Uint8Array(zip), {
    headers: { ...secretDownloadHeaders('ssh-admin-export.zip'), 'Content-Type': 'application/zip' },
  })
}
