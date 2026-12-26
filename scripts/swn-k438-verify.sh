#!/usr/bin/env bash
# Node 24, npm ci and PostgreSQL 16 binaries on PATH. Run as a non-root user.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test scripts/swn-k438-pilot.test.mjs
dir=$(mktemp -d /tmp/swu-pilot.XXXXXXXX)
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then
    pg_ctl -D "$dir/data" -m fast -w stop || return
  fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
initdb -D "$dir/data" -U pilot --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-k $dir -h ''" -w start
export SWU_M2_TEST_URL="postgresql://pilot@localhost/postgres?host=$dir"
export TS_NODE_COMPILER_OPTIONS='{"module":"CommonJS","moduleResolution":"node","experimentalDecorators":true}'
node -r ts-node/register/transpile-only --test scripts/swn-k438-control.test.cjs
