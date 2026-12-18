# SSH Admin

SSH Admin is an administrator-only web app for per-user SSH keys. It is built on the same stack as Informejo: Next.js 16, React 19, Prisma 7, Postgres, NextAuth with Keycloak, and Tailwind 4.

Administrators sign in with Keycloak. Users and groups are records the app manages; they do not sign in. Every key belongs to one person. Groups only bundle people for server grants. The web server never holds a fleet SSH key. A runner on the Ansible host pulls jobs and applies them.

## What it does

- Generate ed25519 keys with OpenSSH, optionally with a passphrase, or import a public key.
- Escrow private keys by default. Escrow uses AES-256-GCM. The key-encryption key comes from systemd-creds in production.
- Offer a one-time download, in OpenSSH or PuTTY `.ppk`, when escrow is turned off.
- Grant a user or a group access to a server or a tag, as a personal account or a shared existing account.
- Track desired state against what is actually installed.
- Queue a dry run (`--check --diff`) or an apply. Approve host keys before Ansible will connect.
- Copy commands for a manual install, then mark the server installed by hand.
- Sync users from Keycloak and servers from NetBox, read-only.
- Write an audit row and an RFC 5424 JSON syslog line for reveals, grants, revokes, and deploys.

SSH certificates are not in this version. `Server.useCa` and the job field `ca.enabled` are reserved and rejected when enabled.

## Local development

```bash
cp example.env .env
# put a 32-byte base64 value in KEY_ENCRYPTION_KEY
docker compose up -d
npm install
npx prisma migrate deploy
npm run dev
```

The app listens on port 3010. The compose file is a development database only. Host packages used by the web app are `openssh-client` and `putty-tools`.

```bash
npm test
npm run typecheck
npm run lint
```

## Production shape

- Postgres: point `DATABASE_URL` at the read-write endpoint of your cluster. Do not use a multi-host URL; node-postgres will not follow one.
- Login and sync: [docs/KEYCLOAK.md](docs/KEYCLOAK.md)
- Encryption key: [docs/KEK.md](docs/KEK.md)
- Runner and Ansible: [docs/RUNNER.md](docs/RUNNER.md) and [docs/job-contract.md](docs/job-contract.md)
- Servers: [docs/NETBOX.md](docs/NETBOX.md)
- Logging: [docs/SYSLOG.md](docs/SYSLOG.md)
- What a compromised web app can and cannot do: [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md)
- systemd: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

No hostnames, account names, or playbook paths from a real environment belong in this repository. Those live in the deployed `.env` and the runner env file.
