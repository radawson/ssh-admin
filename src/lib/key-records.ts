import { randomBytes } from 'crypto'
import { computeDesired, type AccessGrantInput, type AccessKey, type AccessUser } from './access'
import { encryptString } from './crypto'
import { hashToken } from './authz'
import { prisma } from './prisma'
import { generateEd25519, validatePublicKey } from './sshkeygen'

const ONE_TIME_MS = 15 * 60 * 1000

export async function createGeneratedKey(input: {
  sshUserId: string
  comment?: string
  passphrase?: string
  escrow: boolean
  expiresAt?: Date | null
  createdById: string
}) {
  const user = await prisma.sshUser.findUnique({ where: { id: input.sshUserId } })
  if (!user) throw new Error('user not found')
  const comment = (input.comment || `${user.username}@ssh-admin`).replace(/[\r\n]/g, '')
  const generated = await generateEd25519({ comment, passphrase: input.passphrase || undefined })
  const privateBlob = encryptString(generated.privateKey)
  const passBlob = input.passphrase ? encryptString(input.passphrase) : null
  const key = await prisma.sshKey.create({
    data: {
      sshUserId: user.id,
      type: 'ed25519',
      publicKey: generated.publicKey,
      fingerprint: generated.fingerprint,
      comment,
      escrow: input.escrow,
      encPrivateKey: privateBlob.blob,
      encPassphrase: passBlob?.blob || null,
      hasPassphrase: !!input.passphrase,
      kekVersion: privateBlob.kekVersion,
      expiresAt: input.expiresAt || null,
      createdById: input.createdById,
    },
  })
  let oneTime: { id: string; token: string; expiresAt: Date } | null = null
  if (!input.escrow) {
    const token = randomBytes(32).toString('base64url')
    const row = await prisma.oneTimeDownload.create({
      data: { keyId: key.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ONE_TIME_MS) },
    })
    oneTime = { id: row.id, token, expiresAt: row.expiresAt }
  }
  return { key, oneTime }
}

export async function createImportedKey(input: {
  sshUserId: string
  publicKey: string
  comment?: string
  expiresAt?: Date | null
  createdById: string
}) {
  const user = await prisma.sshUser.findUnique({ where: { id: input.sshUserId } })
  if (!user) throw new Error('user not found')
  const validated = await validatePublicKey(input.publicKey)
  return prisma.sshKey.create({
    data: {
      sshUserId: user.id,
      type: validated.publicKey.split(' ')[0] || 'unknown',
      publicKey: validated.publicKey,
      fingerprint: validated.fingerprint,
      comment: input.comment || validated.publicKey.split(' ').slice(2).join(' ') || user.username,
      escrow: false,
      createdById: input.createdById,
      expiresAt: input.expiresAt || null,
    },
  })
}

export async function loadAccessSnapshot() {
  const [users, keys, members, grants, servers, accounts, installs] = await Promise.all([
    prisma.sshUser.findMany(),
    prisma.sshKey.findMany(),
    prisma.groupMember.findMany(),
    prisma.accessGrant.findMany(),
    prisma.server.findMany(),
    prisma.accountState.findMany(),
    prisma.keyInstallation.findMany(),
  ])
  return {
    users: users.map((user): AccessUser => ({ id: user.id, unixUsername: user.unixUsername, enabled: user.enabled })),
    keys: keys.map(
      (key): AccessKey => ({
        id: key.id,
        sshUserId: key.sshUserId,
        publicKey: key.publicKey,
        status: key.status,
        expiresAt: key.expiresAt,
      }),
    ),
    members,
    grants: grants.map(
      (grant): AccessGrantInput => ({
        sshUserId: grant.sshUserId,
        groupId: grant.groupId,
        serverId: grant.serverId,
        tag: grant.tag,
        accountMode: grant.accountMode,
        remoteUser: grant.remoteUser,
      }),
    ),
    servers,
    existingAccounts: accounts.map((account) => ({ serverId: account.serverId, account: account.account, forceLocked: account.forceLocked })),
    existingInstalls: installs.map((install) => ({ keyId: install.keyId, serverId: install.serverId, account: install.account })),
  }
}

export async function previewRevoke(keyId: string) {
  const snapshot = await loadAccessSnapshot()
  const before = computeDesired(snapshot)
  const after = computeDesired({
    ...snapshot,
    keys: snapshot.keys.map((key) => (key.id === keyId ? { ...key, status: 'REVOKED' as const } : key)),
  })
  const serverName = new Map(snapshot.servers.map((server) => [server.id, server.name]))
  const touched = before.installations.filter((install) => install.keyId === keyId && install.desired === 'PRESENT')
  const personal = []
  const shared = []
  for (const install of touched) {
    const account = after.accounts.find((item) => item.serverId === install.serverId && item.account === install.account)
    const row = { serverId: install.serverId, serverName: serverName.get(install.serverId) || install.serverId, account: install.account }
    if (install.mode === 'shared') shared.push(row)
    else personal.push({ ...row, remainsPresent: account?.desired === 'PRESENT' })
  }
  return { personal, shared }
}
