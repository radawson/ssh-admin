# Syslog

Audit events are written to Postgres and, when configured, to syslog as RFC 5424. The message body is one JSON object so a collector can parse it. Secrets are redacted before either write. Reveals and downloads are severity `notice`. Expiry and a stale runner are `warning`.

```
SYSLOG_HOST=logs.example.internal
SYSLOG_PORT=514
SYSLOG_PROTOCOL=udp
SYSLOG_FACILITY=local0
SYSLOG_APP_NAME=ssh-admin
```

`SYSLOG_PROTOCOL` may be `udp`, `tcp`, or `tls`. TCP and TLS use RFC 6587 octet-counting. TLS verifies the server certificate unless `SYSLOG_TLS_INSECURE=true`, which is only for a lab. Leave `SYSLOG_HOST` empty to print the same line on stdout.

An info line looks like:

```
<134>1 2026-12-18T15:04:05.000Z app.example ssh-admin 42 key.reveal - {"action":"key.reveal","entityId":"..."}
```

`<134>` is facility `local0` (16) and severity info (6). Notice is `<133>`. Warning is `<132>`.

## OpenObserve

Point a syslog source at this stream, or run an OpenTelemetry collector that receives syslog and exports to OpenObserve. Parse the message as JSON. Useful alerts:

- `action = key.reveal` or `key.download` or `key.one-time-download`
- `action = key.expired` or `key.expiring`
- `action = runner.stale`
- `action = key.revoke` with `emergencyLock`

The maintenance timer emits the expiry and stale-runner lines. It does not page by itself; the collector does.
