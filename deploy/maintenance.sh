#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# --env-file does not expand dollar signs inside secrets.
exec "${SSH_ADMIN_NODE_BIN:-node}" --env-file=.env -e '
const port = process.env.PORT || "3010";
fetch("http://127.0.0.1:" + port + "/api/internal/maintenance", {
  method: "POST",
  headers: { "x-maintenance-secret": process.env.MAINTENANCE_SECRET || "" },
}).then(async (response) => {
  const text = await response.text();
  console.log(text);
  if (!response.ok) process.exit(1);
});
'
