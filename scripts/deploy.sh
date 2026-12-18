#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo ".env is missing. Copy example.env and fill it in." >&2
  exit 1
fi

npm ci
npm run build
npx prisma migrate deploy
npm prune --omit=dev

chmod +x "$ROOT/scripts/install-systemd-unit.sh" "$ROOT/deploy/start.sh" "$ROOT/deploy/maintenance.sh"
"$ROOT/scripts/install-systemd-unit.sh" ssh-admin production
sudo cp "$ROOT/deploy/ssh-admin-maintenance.service" /etc/systemd/system/ssh-admin-maintenance.service
sudo cp "$ROOT/deploy/ssh-admin-maintenance.timer" /etc/systemd/system/ssh-admin-maintenance.timer
sudo systemctl daemon-reload
sudo systemctl enable --now ssh-admin
sudo systemctl restart ssh-admin
sudo systemctl enable --now ssh-admin-maintenance.timer

echo "Deployment complete."
echo "  systemctl status ssh-admin"
echo "  journalctl -u ssh-admin -f"
