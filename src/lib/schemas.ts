import { z } from 'zod'
import { unixUsernameSchema } from './protected-accounts'

const hostName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/, 'invalid host name')
const tag = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, 'invalid tag')

export const userCreateSchema = z.object({
  username: z.string().regex(/^[A-Za-z0-9._@+-]{1,64}$/, 'invalid username'),
  displayName: z.string().trim().min(1).max(200),
  email: z.union([z.string().email(), z.literal('')]).optional(),
  unixUsername: z.union([unixUsernameSchema(), z.literal('')]).optional(),
})

export const userPatchSchema = z.object({
  displayName: z.string().trim().min(1).max(200).optional(),
  email: z.union([z.string().email(), z.literal(''), z.null()]).optional(),
  unixUsername: z.union([unixUsernameSchema(), z.literal(''), z.null()]).optional(),
  enabled: z.boolean().optional(),
})

export const groupCreateSchema = z.object({
  name: z.string().trim().regex(/^[A-Za-z0-9._-]{1,64}$/, 'invalid group name'),
  description: z.string().max(500).optional(),
})

export const serverSchema = z.object({
  name: hostName,
  address: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535).optional(),
  tags: z.array(tag).optional(),
  enabled: z.boolean().optional(),
})

export const grantSchema = z
  .object({
    sshUserId: z.string().uuid().optional(),
    groupId: z.string().uuid().optional(),
    serverId: z.string().uuid().optional(),
    tag: tag.optional(),
    accountMode: z.enum(['PERSONAL', 'SHARED']),
    remoteUser: z.union([unixUsernameSchema(), z.literal('')]).optional(),
  })
  .superRefine((value, ctx) => {
    if (!!value.sshUserId === !!value.groupId) ctx.addIssue({ code: 'custom', message: 'choose a user or a group' })
    if (!!value.serverId === !!value.tag) ctx.addIssue({ code: 'custom', message: 'choose a server or a tag' })
  })

export const keyGenerateSchema = z.object({
  sshUserId: z.string().uuid(),
  comment: z.string().max(200).optional(),
  passphrase: z.string().max(256).optional(),
  escrow: z.boolean().optional(),
  expiresAt: z.string().datetime().optional(),
})

export const keyImportSchema = z.object({
  sshUserId: z.string().uuid(),
  publicKey: z.string().min(20).max(8192),
  comment: z.string().max(200).optional(),
  expiresAt: z.string().datetime().optional(),
})

export const revokeSchema = z.object({
  emergencyLock: z.boolean().optional(),
  terminateSessions: z.boolean().optional(),
})

export const jobSchema = z.object({
  type: z.enum(['APPLY', 'CHECK', 'HOSTKEY_SCAN']),
  serverIds: z.array(z.string().uuid()).min(1),
  terminateSessions: z.boolean().optional(),
})

export const runnerSchema = z.object({
  name: z.string().trim().regex(/^[A-Za-z0-9._-]{1,64}$/, 'invalid runner name'),
})
