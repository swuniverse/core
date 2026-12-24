#!/bin/bash
set -euo pipefail
umask 077
stage="${1:?Upload-Verzeichnis erforderlich}"
release="${2:?Commit-SHA erforderlich}"
archive_hash="${3:?Release-Prüfsumme erforderlich}"
action="${4:-prepare}"
[[ "$release" =~ ^[a-f0-9]{40}$ && "$archive_hash" =~ ^[a-f0-9]{64}$ ]] || exit 1
[[ "$stage" =~ ^/tmp/swu-release-[a-f0-9]{40}-[0-9]+$ && ! -L "$stage" ]] || exit 1
[[ "$action" == prepare || "$action" == deploy || "$action" == dev ]] || exit 1
[[ "$(id -u)" == 0 ]] || { echo 'Auslieferung als root ausführen' >&2; exit 1; }
if [[ "$action" == dev ]]; then default_root=/opt/swuniverse-dev; else default_root=/opt/swuniverse; fi
export DEPLOYMENT_ROOT="${DEPLOYMENT_ROOT:-$default_root}"
mkdir -p "$DEPLOYMENT_ROOT/state" "$DEPLOYMENT_ROOT/releases" "$DEPLOYMENT_ROOT/static-assets"
exec 9>"$DEPLOYMENT_ROOT/state/deploy.lock"
flock -n 9 || { echo 'Ein Deployment läuft bereits' >&2; exit 1; }
export SWU_DEPLOY_LOCK_HELD=1
printf '%s  %s\n' "$archive_hash" "$stage/release.tar.gz" | sha256sum -c -
# The expected archive hash arrives through the authenticated CI SSH command.
if tar -tzf "$stage/release.tar.gz" | awk '/^\// || /(^|\/)\.\.(\/|$)/ {bad=1} END {exit bad ? 0 : 1}'; then
    echo 'Ungültiger Archivpfad' >&2; exit 1
fi
unpacked="$stage/unpacked"
mkdir -p "$unpacked"
(umask 022; tar -xzf "$stage/release.tar.gz" --no-same-owner -C "$unpacked")
node_binary="$unpacked/node/bin/node"
"$node_binary" "$unpacked/scripts/deployment/verify-release.mjs" "$unpacked" "$release"
assets_id="$("$node_binary" -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).assetsId' "$unpacked/release.json")"
asset_directory="$DEPLOYMENT_ROOT/static-assets/$assets_id"
if [[ -d "$asset_directory" ]]; then
    "$node_binary" "$unpacked/scripts/deployment/verify-release.mjs" "$unpacked" "$release" "$asset_directory"
else
    "$node_binary" "$unpacked/scripts/deployment/verify-release.mjs" "$unpacked" "$release" "$stage/assets"
    mv "$stage/assets" "$asset_directory"
    chown -R root:root "$asset_directory"
    chmod -R a+rX "$asset_directory"
fi
release_directory="$DEPLOYMENT_ROOT/releases/$release"
if [[ -d "$release_directory" ]]; then
    "$node_binary" "$unpacked/scripts/deployment/verify-release.mjs" "$release_directory" "$release" "$asset_directory"
    cmp "$unpacked/release.json" "$release_directory/release.json"
else
    mv "$unpacked" "$release_directory"
    chown -R root:root "$release_directory"
    chmod -R a+rX "$release_directory"
fi
cd "$release_directory"
# Release und Grafiken sind installiert; der Upload würde sonst /tmp füllen.
rm -rf "$stage"
if [[ "$action" == dev ]]; then
    exec bash scripts/deployment/dev-server.sh deploy
fi
"$release_directory/node/bin/node" scripts/deployment/install-host.mjs
exec bash ./deploy-remote.sh "$([[ "$action" == deploy ]] && echo deploy || echo preflight)"
