import { hashToken, runnerCan, type RunnerScope } from './authz'
import { prisma } from './prisma'

export async function requireRunner(request: Request, scope: RunnerScope) {
  const header = request.headers.get('authorization') || ''
  const match = header.match(/^Bearer\s+(\S+)$/)
  if (!match) return null
  const runner = await prisma.runner.findUnique({ where: { tokenHash: hashToken(match[1]) } })
  if (!runner || runner.revokedAt) return null
  if (!runnerCan(runner.scopes, scope)) return null
  return runner
}
