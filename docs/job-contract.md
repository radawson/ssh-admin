# Job contract v1

The JSON Schema is `runner/schema/job-contract-v1.json`. The runner and the app both enforce the same rules in `src/lib/runner-policy.cjs`. A payload is either an apply/check document or a host-key scan. It cannot contain tasks, modules, sudo, or extra fields.

```json
{
  "version": 1,
  "hosts": {
    "web01": {
      "address": "192.0.2.10",
      "port": 22,
      "host_keys": ["ssh-ed25519 AAAA..."],
      "accounts": [
        {
          "name": "jdoe",
          "mode": "personal",
          "state": "locked",
          "terminate_sessions": true,
          "keys_present": [],
          "keys_absent": ["ssh-ed25519 AAAA... comment"]
        }
      ],
      "ca": { "enabled": false }
    }
  }
}
```

Rules:

- `version` is `1`.
- Account names match `^[a-z_][a-z0-9_-]{0,31}$`.
- Public keys are a single line starting with a key type. Leading options such as `command=` are rejected.
- `mode` is `personal` or `shared`. Shared accounts stay `present` and cannot set `terminate_sessions`.
- `terminate_sessions` on a personal account is allowed only when `state` is `locked`.
- `ca.enabled` must be `false`. Version 1 of the runner rejects `true`. Certificate signing, a key revocation list, and sshd reloads are a later version.
- `address` and `port` are always present. Whether the runner uses them depends on `RUNNER_HOST_SOURCE`. See [RUNNER.md](RUNNER.md).

A scan job is `{ "version": 1, "scan": [{ "name", "address", "port" }] }`.

The callback plugin `runner/callback_plugins/ssh_admin_results.py` records the `ssh_admin_result` task and any failed task. The runner posts that file. On apply, the app sets account and key actual state from the payload plus the hosts that failed. A check job stores the log and does not change actual state.

Export downloads a zip of this JSON plus the reference playbook and role. It is public data only. The exporter refuses to build a zip that contains a private key.
