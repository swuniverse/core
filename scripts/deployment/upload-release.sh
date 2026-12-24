#!/bin/bash
set -euo pipefail
umask 077
release="${RELEASE_ID:?RELEASE_ID required}"
action="${DEPLOYMENT_ACTION:-prepare}"
run_id="${GITHUB_RUN_ID:?GITHUB_RUN_ID required}"
[[ "$release" =~ ^[a-f0-9]{40}$ && "$run_id" =~ ^[0-9]+$ ]] || exit 1
[[ "$action" == prepare || "$action" == deploy || "$action" == dev ]] || exit 1
remote_root=/opt/swuniverse
if [[ "$action" == dev ]]; then remote_root=/opt/swuniverse-dev; fi
[[ "${SSH_PORT:-22}" =~ ^[0-9]+$ ]] || exit 1
: "${SSH_HOST:?SSH_HOST required}" "${SSH_USERNAME:?SSH_USERNAME required}" "${SSH_KEY:?SSH_KEY required}" "${SSH_KNOWN_HOSTS:?SSH_KNOWN_HOSTS required}"
local_state="$(mktemp -d)"
trap 'rm -rf "$local_state"' EXIT
printf '%s\n' "$SSH_KEY" > "$local_state/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$local_state/known_hosts"
chmod 600 "$local_state/key" "$local_state/known_hosts"
ssh_options=(-i "$local_state/key" -p "${SSH_PORT:-22}" -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$local_state/known_hosts")
remote="${SSH_USERNAME}@${SSH_HOST}"
stage="/tmp/swu-release-$release-$run_id"
asset_id="$(node -p 'JSON.parse(require("fs").readFileSync("output/release/release.json")).assetsId')"
[[ "$asset_id" =~ ^[a-f0-9]{40}$ ]] || exit 1
ssh "${ssh_options[@]}" "$remote" "mkdir -p '$stage/assets'; chmod 700 '$stage'"
# rsync transport uses the exact same pinned host key and private identity.
export RSYNC_RSH="ssh -i $local_state/key -p ${SSH_PORT:-22} -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$local_state/known_hosts"
rsync -a output/release.tar.gz scripts/deployment/receive-release.sh "$remote:$stage/"
asset_present="$(ssh "${ssh_options[@]}" "$remote" "if [ \"\$(id -u)\" = 0 ]; then test -d '$remote_root/static-assets/$asset_id'; else sudo -n test -d '$remote_root/static-assets/$asset_id'; fi" && echo yes || echo no)"
if [[ "$asset_present" != yes ]]; then
    list_assets="find '$remote_root/static-assets' -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\\n'"
    previous_assets="$(ssh "${ssh_options[@]}" "$remote" "if [ \"\$(id -u)\" = 0 ]; then if [ -d '$remote_root/static-assets' ]; then $list_assets; fi; else if sudo -n test -d '$remote_root/static-assets'; then sudo -n $list_assets; fi; fi" | sort -n | tail -n 1 | cut -d ' ' -f 2)"
    rsync_options=()
    if [[ "$previous_assets" =~ ^[a-f0-9]{40}$ ]]; then
        rsync_options+=("--link-dest=$remote_root/static-assets/$previous_assets")
        if [[ "$SSH_USERNAME" != root ]]; then rsync_options+=("--rsync-path=sudo -n rsync"); fi
    fi
    node -e 'process.stdout.write(Object.keys(JSON.parse(require("fs").readFileSync("output/release/release.json")).assetsFiles).join("\0")+"\0")' > "$local_state/assets-list"
    rsync -a --checksum "${rsync_options[@]}" --from0 --files-from="$local_state/assets-list" assets/ "$remote:$stage/assets/"
fi
archive_hash="$(sha256sum output/release.tar.gz | cut -d ' ' -f 1)"
ssh "${ssh_options[@]}" "$remote" "if [ \"\$(id -u)\" = 0 ]; then exec bash '$stage/receive-release.sh' '$stage' '$release' '$archive_hash' '$action'; else exec sudo -n bash '$stage/receive-release.sh' '$stage' '$release' '$archive_hash' '$action'; fi"
