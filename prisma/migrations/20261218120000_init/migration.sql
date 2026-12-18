-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Source" AS ENUM ('MANUAL', 'KEYCLOAK', 'NETBOX');

-- CreateEnum
CREATE TYPE "KeyStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AccountDesired" AS ENUM ('PRESENT', 'LOCKED');

-- CreateEnum
CREATE TYPE "AccountActual" AS ENUM ('UNKNOWN', 'PRESENT', 'LOCKED', 'FAILED');

-- CreateEnum
CREATE TYPE "InstallDesired" AS ENUM ('PRESENT', 'ABSENT');

-- CreateEnum
CREATE TYPE "InstallActual" AS ENUM ('PENDING', 'INSTALLED', 'REMOVED', 'FAILED');

-- CreateEnum
CREATE TYPE "InstallMethod" AS ENUM ('ANSIBLE', 'MANUAL');

-- CreateEnum
CREATE TYPE "AccountMode" AS ENUM ('PERSONAL', 'SHARED');

-- CreateEnum
CREATE TYPE "HostKeyStatus" AS ENUM ('UNKNOWN', 'PENDING', 'APPROVED', 'MISMATCH');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('APPLY', 'CHECK', 'HOSTKEY_SCAN');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'CLAIMED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "SyncSource" AS ENUM ('KEYCLOAK', 'NETBOX');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "lastLoginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SshUser" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT,
    "unixUsername" TEXT,
    "keycloakSub" TEXT,
    "source" "Source" NOT NULL DEFAULT 'MANUAL',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SshUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "source" "Source" NOT NULL DEFAULT 'MANUAL',
    "keycloakPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "groupId" TEXT NOT NULL,
    "sshUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("groupId","sshUserId")
);

-- CreateTable
CREATE TABLE "SshKey" (
    "id" TEXT NOT NULL,
    "sshUserId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'ed25519',
    "publicKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "escrow" BOOLEAN NOT NULL DEFAULT true,
    "encPrivateKey" TEXT,
    "encPassphrase" TEXT,
    "hasPassphrase" BOOLEAN NOT NULL DEFAULT false,
    "kekVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "KeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SshKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OneTimeDownload" (
    "id" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OneTimeDownload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Server" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 22,
    "tags" TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "useCa" BOOLEAN NOT NULL DEFAULT false,
    "source" "Source" NOT NULL DEFAULT 'MANUAL',
    "netboxId" TEXT,
    "hostKeys" JSONB,
    "pendingHostKeys" JSONB,
    "hostKeyStatus" "HostKeyStatus" NOT NULL DEFAULT 'UNKNOWN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Server_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessGrant" (
    "id" TEXT NOT NULL,
    "sshUserId" TEXT,
    "groupId" TEXT,
    "serverId" TEXT,
    "tag" TEXT,
    "accountMode" "AccountMode" NOT NULL,
    "remoteUser" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountState" (
    "id" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "desired" "AccountDesired" NOT NULL,
    "actual" "AccountActual" NOT NULL DEFAULT 'UNKNOWN',
    "forceLocked" BOOLEAN NOT NULL DEFAULT false,
    "forceLockedReason" TEXT,
    "forceLockedById" TEXT,
    "forceLockedAt" TIMESTAMP(3),
    "lastJobId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyInstallation" (
    "id" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "serverId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "desired" "InstallDesired" NOT NULL,
    "actual" "InstallActual" NOT NULL DEFAULT 'PENDING',
    "method" "InstallMethod",
    "lastJobId" TEXT,
    "lastVerifiedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KeyInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Runner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Runner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeployJob" (
    "id" TEXT NOT NULL,
    "type" "JobType" NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "payload" JSONB NOT NULL,
    "log" TEXT NOT NULL DEFAULT '',
    "results" JSONB,
    "claimedById" TEXT,
    "createdById" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DeployJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncRun" (
    "id" TEXT NOT NULL,
    "source" "SyncSource" NOT NULL,
    "status" "SyncStatus" NOT NULL,
    "stats" JSONB NOT NULL,
    "warnings" JSONB NOT NULL,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" JSONB NOT NULL,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "SshUser_username_key" ON "SshUser"("username");

-- CreateIndex
CREATE UNIQUE INDEX "SshUser_unixUsername_key" ON "SshUser"("unixUsername");

-- CreateIndex
CREATE UNIQUE INDEX "SshUser_keycloakSub_key" ON "SshUser"("keycloakSub");

-- CreateIndex
CREATE INDEX "SshUser_enabled_idx" ON "SshUser"("enabled");

-- CreateIndex
CREATE INDEX "SshUser_source_idx" ON "SshUser"("source");

-- CreateIndex
CREATE UNIQUE INDEX "Group_name_key" ON "Group"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Group_keycloakPath_key" ON "Group"("keycloakPath");

-- CreateIndex
CREATE INDEX "GroupMember_sshUserId_idx" ON "GroupMember"("sshUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SshKey_fingerprint_key" ON "SshKey"("fingerprint");

-- CreateIndex
CREATE INDEX "SshKey_sshUserId_idx" ON "SshKey"("sshUserId");

-- CreateIndex
CREATE INDEX "SshKey_status_idx" ON "SshKey"("status");

-- CreateIndex
CREATE INDEX "SshKey_expiresAt_idx" ON "SshKey"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "OneTimeDownload_tokenHash_key" ON "OneTimeDownload"("tokenHash");

-- CreateIndex
CREATE INDEX "OneTimeDownload_keyId_idx" ON "OneTimeDownload"("keyId");

-- CreateIndex
CREATE INDEX "OneTimeDownload_expiresAt_idx" ON "OneTimeDownload"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Server_name_key" ON "Server"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Server_netboxId_key" ON "Server"("netboxId");

-- CreateIndex
CREATE INDEX "Server_enabled_idx" ON "Server"("enabled");

-- CreateIndex
CREATE INDEX "Server_source_idx" ON "Server"("source");

-- CreateIndex
CREATE INDEX "AccessGrant_sshUserId_idx" ON "AccessGrant"("sshUserId");

-- CreateIndex
CREATE INDEX "AccessGrant_groupId_idx" ON "AccessGrant"("groupId");

-- CreateIndex
CREATE INDEX "AccessGrant_serverId_idx" ON "AccessGrant"("serverId");

-- CreateIndex
CREATE INDEX "AccessGrant_tag_idx" ON "AccessGrant"("tag");

-- CreateIndex
CREATE INDEX "AccountState_desired_idx" ON "AccountState"("desired");

-- CreateIndex
CREATE UNIQUE INDEX "AccountState_serverId_account_key" ON "AccountState"("serverId", "account");

-- CreateIndex
CREATE INDEX "KeyInstallation_serverId_idx" ON "KeyInstallation"("serverId");

-- CreateIndex
CREATE INDEX "KeyInstallation_desired_idx" ON "KeyInstallation"("desired");

-- CreateIndex
CREATE UNIQUE INDEX "KeyInstallation_keyId_serverId_account_key" ON "KeyInstallation"("keyId", "serverId", "account");

-- CreateIndex
CREATE UNIQUE INDEX "Runner_name_key" ON "Runner"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Runner_tokenHash_key" ON "Runner"("tokenHash");

-- CreateIndex
CREATE INDEX "DeployJob_status_createdAt_idx" ON "DeployJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SyncRun_source_startedAt_idx" ON "SyncRun"("source", "startedAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_sshUserId_fkey" FOREIGN KEY ("sshUserId") REFERENCES "SshUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SshKey" ADD CONSTRAINT "SshKey_sshUserId_fkey" FOREIGN KEY ("sshUserId") REFERENCES "SshUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SshKey" ADD CONSTRAINT "SshKey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneTimeDownload" ADD CONSTRAINT "OneTimeDownload_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "SshKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_sshUserId_fkey" FOREIGN KEY ("sshUserId") REFERENCES "SshUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountState" ADD CONSTRAINT "AccountState_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountState" ADD CONSTRAINT "AccountState_forceLockedById_fkey" FOREIGN KEY ("forceLockedById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyInstallation" ADD CONSTRAINT "KeyInstallation_keyId_fkey" FOREIGN KEY ("keyId") REFERENCES "SshKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyInstallation" ADD CONSTRAINT "KeyInstallation_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeployJob" ADD CONSTRAINT "DeployJob_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "Runner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeployJob" ADD CONSTRAINT "DeployJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Access grants have exactly one subject and one target.
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_subject_check" CHECK ((("sshUserId" IS NOT NULL)::int + ("groupId" IS NOT NULL)::int) = 1);

ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_target_check" CHECK ((("serverId" IS NOT NULL)::int + ("tag" IS NOT NULL)::int) = 1);

ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_mode_check" CHECK (("accountMode" = 'PERSONAL' AND "remoteUser" IS NULL) OR ("accountMode" = 'SHARED' AND "remoteUser" IS NOT NULL));
