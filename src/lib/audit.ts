import { Prisma } from '@/generated/prisma/client'
import { prisma } from './prisma'
import { redact } from './redact'
import { sendSyslog, type Severity } from './syslog'

export async function audit(input: {
  actorId?: string | null
  action: string
  entityType: string
  entityId?: string | null
  details?: Record<string, unknown>
  ip?: string | null
  severity?: Severity
}): Promise<void> {
  const details = redact(input.details ?? {}) as Record<string, unknown>
  await prisma.auditLog.create({
    data: {
      actorId: input.actorId || null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId || null,
      details: details as Prisma.InputJsonValue,
      ip: input.ip || null,
    },
  })
  try {
    await sendSyslog(input.severity || 'info', input.action, {
      action: input.action,
      actorId: input.actorId || null,
      entityType: input.entityType,
      entityId: input.entityId || null,
      ip: input.ip || null,
      details,
    })
  } catch (error) {
    console.error('syslog send failed', error instanceof Error ? error.message : error)
  }
}

export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || null
  return request.headers.get('x-real-ip')
}
