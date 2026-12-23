#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
compose=(docker compose -f docker-compose.mcp.yml)
docker network inspect core_default >/dev/null
"${compose[@]}" build
dir=/etc/swu-mcp
install -d -m 0700 "$dir"
umask 077
for name in token password; do
  if [[ ! -e "$dir/$name" ]]; then
    openssl rand -hex 32 > "$dir/$name"
  fi
  grep -qxE '[a-f0-9]{64}' "$dir/$name"
  chown 65532:65532 "$dir/$name"
  chmod 0400 "$dir/$name"
done
if [[ ! -e "$dir/initialized" ]]; then
  { cat "$dir/password"; cat apps/admin-mcp/reader.sql; } |
    docker exec -i swuniverse-prod-db sh -ec '
      read -r SWU_READER_PASSWORD
      export SWU_READER_PASSWORD
      exec psql -X -U swuniverse -d swuniverse
    '
  touch "$dir/initialized"
fi
"${compose[@]}" up -d --no-build --wait
