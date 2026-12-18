import { renderManualInstructions, type ManualAccount } from './manual'
import { prisma } from './prisma'

export async function manualForServer(id: string): Promise<{ serverName: string; text: string } | null> {
  const server = await prisma.server.findUnique({
    where: { id },
    include: { accounts: true, installations: { include: { key: true } } },
  })
  if (!server) return null
  const names = new Set<string>([
    ...server.accounts.map((account) => account.account),
    ...server.installations.map((install) => install.account),
  ])
  const accounts: ManualAccount[] = [...names].sort().map((name) => {
    const account = server.accounts.find((item) => item.account === name)
    const installs = server.installations.filter((install) => install.account === name)
    return {
      name,
      mode: account ? 'personal' : 'shared',
      state: account?.desired === 'LOCKED' ? 'locked' : 'present',
      keysPresent: installs.filter((install) => install.desired === 'PRESENT').map((install) => install.key.publicKey),
      keysAbsent: installs.filter((install) => install.desired === 'ABSENT').map((install) => install.key.publicKey),
    }
  })
  return { serverName: server.name, text: renderManualInstructions(server.name, accounts) }
}
