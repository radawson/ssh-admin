# Deployment

Production is a Node process under systemd, in front of your existing Postgres. The compose file in the repo is only for local development.

## Database

`DATABASE_URL` must be a single read-write URL. On a Patroni cluster that is the HAProxy or VIP address of the primary, not a comma-separated list of nodes. node-postgres does not accept a multi-host URL and will not follow one.

Create the database and role out of band, then:

```bash
npx prisma migrate deploy
```

`scripts/deploy.sh` runs install, build, migrate, and installs the unit.

## Process

`deploy/start.sh` runs `next start` with `node --env-file=.env` when that file exists. The shell does not source `.env`, so `$` inside secrets is not expanded.

`scripts/install-systemd-unit.sh` writes a unit that loads the KEK with `LoadCredentialEncrypted`. See [KEK.md](KEK.md). The default path is `/etc/credstore.encrypted/ssh-admin-kek`. Override it with `SSH_ADMIN_KEK_CRED`.

```bash
sudo systemctl status ssh-admin
journalctl -u ssh-admin -f
```

## Maintenance timer

`deploy/ssh-admin-maintenance.timer` calls `POST /api/internal/maintenance` once an hour with `MAINTENANCE_SECRET`. The endpoint:

- marks expired keys and, when `AUTO_DEPLOY_ON_EXPIRY=true`, queues an apply for the servers that had them
- warns on keys inside `EXPIRY_WARN_DAYS`
- warns when a runner has not been seen for `STALE_RUNNER_MINUTES`
- deletes expired one-time downloads and wipes ciphertext for non-escrowed keys that no longer have a live download
- runs Keycloak and NetBox sync when those integrations are configured

The secret is compared in constant time. Leave it long and random.

## Packages on the web VM

`openssh-client` and `putty-tools`. Not Ansible, and not a key that can log into servers.

## Packages on the Ansible host

Node, Ansible, `ansible.posix`, and the runner unit in [RUNNER.md](RUNNER.md). The playbook path is whatever `RUNNER_PLAYBOOK` says. It can be the reference role in this repo or a role in your production Ansible checkout that implements [job contract v1](job-contract.md).
