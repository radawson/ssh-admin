# Threat model

The web VM is a desired-state database with a UI. It is not an Ansible controller.

## What the web VM stores

- Public keys, fingerprints, and grants.
- Escrowed private keys and passphrases, encrypted under the KEK.
- Runner tokens as SHA-256 hashes.
- Approved SSH host keys. Those are public.

It does not store the Ansible become key, an inventory of credentials, or sudo. The KEK is in systemd-creds, not in `.env`, in production.

## What a stolen administrator session can do

Anything the UI can do: read escrowed private keys after a fresh sign-in, change grants, queue jobs. Reveals are audited. Step-up auth shortens the window. It does not remove the need to trust administrators.

## What a compromised web app can do

The runner re-checks every job against its own allowlist, CIDR list, and protected-account list. A job can only name accounts and public keys. It cannot ship an arbitrary task or grant sudo.

Remaining risk: an attacker who can write jobs can add a public key to a non-protected, non-sudo account on an allowlisted host, or lock a personal account the app already manages. They cannot target `root` or the rest of `PROTECTED_ACCOUNTS`, they cannot point an allowlisted name at an address outside `RUNNER_ALLOWED_CIDRS` when addresses come from the job, and they cannot turn on SSH CA trust in this version.

Host keys are pinned after approval. A compromised app can submit a new key for approval, but a person has to approve it before Ansible will trust it. With `RUNNER_KNOWN_HOSTS=system` that approval step is the Ansible host's existing known_hosts file instead.

## What the runner will not do

- Run a job that mentions a protected account, on the app side and again on the runner and in the role.
- Manage an existing account whose UID is below `RUNNER_MIN_UID` (default 1000).
- Create or lock a shared account, or kill its sessions.
- Replace an `authorized_keys` file wholesale. Unmanaged keys are left in place so a shared account cannot be locked out by accident.
- Delete home directories. Locking is `usermod -L` and `chage -E 0`. Re-enabling runs `chage -E -1` and sets the password field back to `*`.

## One-time downloads

The token is not a bearer credential. The route requires an administrator session and a recent sign-in, marks the row used in the same update that checks it is unused and unexpired, and sends `Cache-Control: no-store`. A second request fails.

## Backups

Back up Postgres and the KEK separately. Either one without the other is not a usable copy of the escrowed keys.
