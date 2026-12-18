# Runner

The web VM does not have Ansible and does not have a key that can log into the fleet. A small process on the Ansible host polls the app.

## Install

Copy this repository to the Ansible host, or at least `runner/`, `src/lib/runner-policy.cjs`, and `ansible/`. Install Node 22 or 24 and Ansible, including the `ansible.posix` collection:

```bash
ansible-galaxy collection install -r ansible/collections/requirements.yml
```

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin ssh-admin-runner
sudo mkdir -p /etc/ssh-admin /var/lib/ssh-admin
sudo cp runner/example.runner.env /etc/ssh-admin/runner.env
sudo cp runner/ssh-admin-runner.service /etc/systemd/system/ssh-admin-runner.service
sudo systemctl enable --now ssh-admin-runner
```

Create the runner token on the Deploy page. It is shown once. It is stored as a SHA-256 hash and can call only `/api/runner/*`.

## Settings

| Variable | Meaning |
| --- | --- |
| `SSH_ADMIN_URL` | Origin of the web app |
| `SSH_ADMIN_RUNNER_TOKEN` | Bearer token from the Deploy page |
| `RUNNER_PLAYBOOK` | Playbook to run. The bundled reference is `ansible/site.yml`. A production checkout can be used instead, as long as it honors the job contract. |
| `RUNNER_INVENTORY` | Existing inventory. Used when `RUNNER_HOST_SOURCE` is `inventory` or `both`. |
| `RUNNER_HOST_SOURCE` | `inventory` (default), `payload`, or `both` |
| `RUNNER_ALLOWED_HOSTS` | Comma-separated globs, or `re:` plus a regular expression. In inventory mode an empty list means "anything in the inventory". In payload mode an empty list rejects every host. |
| `RUNNER_ALLOWED_CIDRS` | IPv4 ranges. Payload addresses must be IP addresses inside one of these ranges. Names are rejected so DNS cannot bypass the list. |
| `RUNNER_PROTECTED_ACCOUNTS` | Accounts the runner refuses, in addition to `root`. Passed into the role. |
| `RUNNER_KNOWN_HOSTS` | File the runner writes approved keys into, or `system` to use the Ansible host's own `known_hosts`. |
| `RUNNER_MIN_UID` | Passed to the role. Default 1000. |

`inventory` ignores `address` and `port` from the job and logs a warning when they differ from the inventory. `payload` builds a temporary inventory from the job, after the name and CIDR checks. `both` uses the inventory when the host is already in it, and otherwise falls back to the payload rules.

Before Ansible starts, the runner rejects the whole job if any host is not allowed, any account is protected, `ca.enabled` is true, or `terminate_sessions` is set on a shared account. The playbook is always invoked with `--limit`.

## Host keys

A scan job runs `ssh-keyscan` on the Ansible host and posts the keys back. An administrator approves them in the UI. The next apply writes those keys to `RUNNER_KNOWN_HOSTS` and runs Ansible with `StrictHostKeyChecking=yes`. Unknown or changed keys fail the host. They are never accepted automatically. A mismatch is shown on the server page until someone approves the new scan.

## Dry run

Preview on the Deploy page queues a `CHECK` job. The runner adds `--check --diff`. The log is stored on the job. Actual state in the database is updated only for `APPLY`.

## Reference role

`ansible/roles/ssh_admin_keys` implements contract v1:

- personal `present`: create the account if needed, set the password field to `*` (not `!`, because OpenSSH with `UsePAM no` rejects key login when the field starts with `!`), and run `chage -E -1` so a previously locked account can log in again
- personal `locked`: `usermod -L` and `chage -E 0`; `loginctl terminate-user` and `pkill` only when `terminate_sessions` is true
- shared: the account must already exist; it is never created, locked, or logged out
- `authorized_key` present or absent per key, never exclusive
- refuses protected names and existing UIDs below `ssh_admin_min_uid`
- does not edit `sshd_config` and does not reload sshd

Removing a key does not end an SSH session that is already open. Session termination is a separate flag and only applies to personal accounts moving to locked.

The role can be linted with `ansible-lint ansible`. The Molecule scenario in `ansible/molecule/default` covers create, lock with and without session termination, re-enable (`chage -E -1` restores key login), and a shared account left untouched. Run it with Docker:

```bash
cd ansible && molecule test
```
