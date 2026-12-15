#!/bin/bash
set -euo pipefail
release="${1:?Release-Verzeichnis erforderlich}"
name="swu-hybrid-rehearsal-${GITHUB_RUN_ID:-local}-$$"
image="swu-hybrid-rehearsal-test:local"
log_directory="${SWU_REHEARSAL_LOG_DIR:-/tmp/swu-hybrid-rehearsal-logs}"
mkdir -p "$log_directory"
cleanup() {
    local status=$?
    docker logs "$name" > "$log_directory/host-boot.log" 2>&1 || true
    docker inspect --format '{{json .State}}' "$name" > "$log_directory/host-state.json" 2>&1 || true
    docker cp "$name:/work/fresh-migrations.log" "$log_directory/fresh-migrations.log" >/dev/null 2>&1 || true
    docker cp "$name:/opt/swuniverse/state/deployment.log" "$log_directory/deployment.log" >/dev/null 2>&1 || true
    docker cp "$name:/opt/swuniverse/proxy/Caddyfile" "$log_directory/Caddyfile" >/dev/null 2>&1 || true
    docker exec "$name" docker logs --tail 100 swuniverse-prod-caddy > "$log_directory/caddy.log" 2>&1 || true
    docker exec "$name" journalctl -u swuniverse-backend.service --no-pager > "$log_directory/backend-journal.log" 2>&1 || true
    if (( status != 0 )); then
        printf 'Linux rehearsal failed; host boot diagnostics:\n' >&2
        cat "$log_directory/host-state.json" >&2
        tail -n 80 "$log_directory/host-boot.log" >&2
    fi
    docker stop -t 15 "$name" >/dev/null 2>&1 || true
    docker rm "$name" >/dev/null 2>&1 || true
    return "$status"
}
trap cleanup EXIT
docker build --platform linux/amd64 -f scripts/deployment/Dockerfile.rehearsal -t "$image" .
docker run --platform linux/amd64 --privileged --cgroupns=private --memory=2g --cpus=2 --name "$name" -d "$image"
systemd_ready=false
for (( attempt=0; attempt<60; attempt++ )); do
    if docker exec "$name" systemctl show --property=Version --value > "$log_directory/systemd-ready.log" 2>&1; then
        systemd_ready=true
        break
    fi
    if [[ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]]; then
        printf 'Linux rehearsal host exited before systemd became ready.\n' >&2
        exit 1
    fi
    sleep 1
done
if [[ "$systemd_ready" != true ]]; then
    printf 'Linux rehearsal systemd did not become ready within 60 seconds.\n' >&2
    cat "$log_directory/systemd-ready.log" >&2
    exit 1
fi
docker exec "$name" bash -c 'mkdir -p /etc/docker /work; printf "%s\n" "{\"storage-driver\":\"vfs\",\"bip\":\"10.201.0.1/24\",\"default-address-pools\":[{\"base\":\"10.200.0.0/16\",\"size\":24}]}" > /etc/docker/daemon.json; touch /run/swu-rehearsal; systemctl start docker dbus'
docker exec "$name" docker info >/dev/null
docker cp "$release/." "$name:/work/release"
docker cp assets/planets/205.gif "$name:/work/205.gif"
docker exec -e SWU_ISOLATED_REHEARSAL=1 "$name" /work/release/node/bin/node /work/release/scripts/deployment/rehearsal-host.mjs
