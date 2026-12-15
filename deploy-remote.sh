#!/bin/bash
set -euo pipefail
umask 077
export DEPLOYMENT_ROOT="${DEPLOYMENT_ROOT:-/opt/swuniverse}"
command -v flock >/dev/null || { echo 'flock fehlt' >&2; exit 1; }
cd "$(dirname "$0")"
if [[ -x node/bin/node ]]; then
    deployment_node="$PWD/node/bin/node"
else
    command -v node >/dev/null || { echo 'Fertiges Release mit Node.js erforderlich' >&2; exit 1; }
    deployment_node="$(command -v node)"
fi
mkdir -p "$DEPLOYMENT_ROOT/state"
if [[ "${SWU_DEPLOY_LOCK_HELD:-}" != 1 ]]; then
    exec 9>"$DEPLOYMENT_ROOT/state/deploy.lock"
fi
flock -n 9 || { echo 'Ein Deployment läuft bereits' >&2; exit 1; }
exec "$deployment_node" scripts/deployment/production.mjs "$@"
