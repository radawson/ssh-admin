import type { AccessGrantInput, AccessKey, AccessServer, AccessUser, ExistingAccount, ExistingInstall } from './access'
import { computeDesired } from './access'
import { prisma } from './prisma'

export async function reconcile(): Promise<void> {
  const [users, keys, members, grants, servers, accounts, installs] = await Promise.all([
    prisma.sshUser.findMany(),
    prisma.sshKey.findMany(),
    prisma.groupMember.findMany(),
    prisma.accessGrant.findMany(),
    prisma.server.findMany(),
    prisma.accountState.findMany(),
    prisma.keyInstallation.findMany(),
  ])

  const desired = computeDesired({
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
    members: members.map((member) => ({ groupId: member.groupId, sshUserId: member.sshUserId })),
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
    servers: servers.map((server): AccessServer => ({ id: server.id, name: server.name, tags: server.tags, enabled: server.enabled })),
    existingAccounts: accounts.map((account): ExistingAccount => ({ serverId: account.serverId, account: account.account, forceLocked: account.forceLocked })),
    existingInstalls: installs.map((install): ExistingInstall => ({ keyId: install.keyId, serverId: install.serverId, account: install.account })),
  })

  const accountKey = (serverId: string, account: string) => `${serverId}|${account}`
  const existingAccounts = new Map(accounts.map((account) => [accountKey(account.serverId, account.account), account]))
  for (const row of desired.accounts) {
    const existing = existingAccounts.get(accountKey(row.serverId, row.account))
    if (!existing) {
      await prisma.accountState.create({
        data: { serverId: row.serverId, account: row.account, desired: row.desired, actual: 'UNKNOWN' },
      })
    } else if (existing.desired !== row.desired) {
      await prisma.accountState.update({ where: { id: existing.id }, data: { desired: row.desired } })
    }
  }

  const installKey = (keyId: string, serverId: string, account: string) => `${keyId}|${serverId}|${account}`
  const existingInstalls = new Map(installs.map((install) => [installKey(install.keyId, install.serverId, install.account), install]))
  for (const row of desired.installations) {
    const existing = existingInstalls.get(installKey(row.keyId, row.serverId, row.account))
    if (!existing) {
      await prisma.keyInstallation.create({
        data: {
          keyId: row.keyId,
          serverId: row.serverId,
          account: row.account,
          desired: row.desired,
          actual: 'PENDING',
        },
      })
    } else if (existing.desired !== row.desired) {
      await prisma.keyInstallation.update({ where: { id: existing.id }, data: { desired: row.desired } })
    }
  }
}
