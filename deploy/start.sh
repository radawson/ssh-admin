#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Node parses the env file itself. Sourcing it would expand secrets.
export NODE_ENV="${NODE_ENV:-production}"
args=()
if [[ -f .env ]]; then
  args+=(--env-file=.env)
fi

exec "${SSH_ADMIN_NODE_BIN:-node}" "${args[@]}" node_modules/next/dist/bin/next start -p "${PORT:-3010}"
