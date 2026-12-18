#!/usr/bin/env bash
# Install the ssh-admin systemd unit.
# Usage: ./scripts/install-systemd-unit.sh <unit-name> <NODE_ENV>
set -euo pipefail

NAME="${1:?unit name required}"
NODE_ENV="${2:?NODE_ENV required}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_USER="${SSH_ADMIN_SERVICE_USER:-${SUDO_USER:-$USER}}"
NODE_BIN="${SSH_ADMIN_NODE_BIN:-$(command -v node)}"
KEK_CRED="${SSH_ADMIN_KEK_CRED:-/etc/credstore.encrypted/ssh-admin-kek}"

if [[ -z "$NODE_BIN" ]]; then
  echo "node was not found on PATH" >&2
  exit 1
fi

UNIT_PATH="/etc/systemd/system/${NAME}.service"
TMP_UNIT="$(mktemp)"

cat > "$TMP_UNIT" <<EOF
[Unit]
Description=SSH Admin (${NODE_ENV})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
WorkingDirectory=${ROOT}
Environment=NODE_ENV=${NODE_ENV}
Environment=SSH_ADMIN_NODE_BIN=${NODE_BIN}
ExecStart=/bin/bash ${ROOT}/deploy/start.sh
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
LoadCredentialEncrypted=ssh-admin-kek:${KEK_CRED}

[Install]
WantedBy=multi-user.target
EOF

chmod +x "${ROOT}/deploy/start.sh" "${ROOT}/deploy/maintenance.sh"
sudo cp "$TMP_UNIT" "$UNIT_PATH"
rm -f "$TMP_UNIT"
sudo systemctl daemon-reload
echo "Installed ${UNIT_PATH}"
echo "KEK credential expected at ${KEK_CRED}"
