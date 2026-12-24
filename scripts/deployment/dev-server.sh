#!/bin/bash
# Testumgebung dev.swuniverse.net. Liegt in jedem Release; läuft als root auf dem Server.
#   deploy        dieses Release starten (macht die Auslieferung aus GitHub Actions)
#   refresh-data  Dev-Datenbank durch eine anonymisierte Kopie der Produktionsdaten ersetzen
# Die Actions-Protokolle sind öffentlich: Geheimnisse nie ausgeben.
set -euo pipefail
umask 077
root="${DEPLOYMENT_ROOT:-/opt/swuniverse-dev}"
prod_root=/opt/swuniverse
prod_db=swuniverse-prod-db
[[ "$root" =~ ^/[A-Za-z0-9/._-]+$ && "$root" != "$prod_root" ]] || { echo 'Ungültiges Dev-Verzeichnis' >&2; exit 1; }
release_dir="$(cd "$(dirname "$(readlink -f "$0")")/../.." && pwd)"
release="$(basename "$release_dir")"
[[ "$release" =~ ^[a-f0-9]{40}$ && "$release_dir" == "$root/releases/$release" ]] || { echo 'Aus einem Release im Dev-Verzeichnis starten' >&2; exit 1; }
node="$release_dir/node/bin/node"
config="$root/config"
mkdir -p "$config" "$root/state" "$root/data/alliance-assets"
if [[ "${SWU_DEPLOY_LOCK_HELD:-}" != 1 ]]; then
    exec 9>"$root/state/deploy.lock"
    flock -n 9 || { echo 'Ein Dev-Deployment läuft bereits' >&2; exit 1; }
fi

compose() {
    docker compose --project-directory "$release_dir" --env-file "$config/stack.env" \
        -f "$release_dir/docker-compose.server-dev.yml" "$@"
}
dev_psql() { compose exec -T swu-dev-db psql -X -q -v ON_ERROR_STOP=1 -U swuniverse "$@"; }
hash_password() {
    (cd "$release_dir" && PASSWORD="$1" "$node" -e 'console.log(require("bcrypt").hashSync(process.env.PASSWORD, 12))')
}

write_config() {
    if [[ ! -e "$config/secrets.env" ]]; then
        for name in DB_PASSWORD JWT_SECRET EMAIL_BLOCKLIST_PEPPER WEB_PASSWORD LOGIN_PASSWORD; do
            echo "$name=$(openssl rand -hex 24)"
        done > "$config/secrets.env.new"
        mv "$config/secrets.env.new" "$config/secrets.env"
    fi
    # shellcheck source=/dev/null
    source "$config/secrets.env"
    if [[ ! -e "$config/basic-auth.caddy" ]]; then
        printf 'basic_auth {\n\tdev %s\n}\n' "$(hash_password "$WEB_PASSWORD")" > "$config/basic-auth.caddy.new"
        mv "$config/basic-auth.caddy.new" "$config/basic-auth.caddy"
    fi
    cat > "$config/backend.env" <<ENV
NODE_ENV=development
TZ=Europe/Berlin
GAME_TIMEZONE=Europe/Berlin
PORT=3001
DATABASE_URL=postgresql://swuniverse:$DB_PASSWORD@swu-dev-db:5432/swuniverse
REDIS_URL=redis://swu-dev-redis:6379
JWT_SECRET=$JWT_SECRET
EMAIL_BLOCKLIST_PEPPER=$EMAIL_BLOCKLIST_PEPPER
CORS_ORIGIN=https://dev.swuniverse.net
APP_BASE_URL=https://dev.swuniverse.net
PUBLIC_URL=https://dev.swuniverse.net
ALLIANCE_ASSET_DIR=/data/alliance-assets
MULTI_ACCOUNT_IP=false
ENV
    local assets
    assets="$("$node" -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).assetsId' "$release_dir/release.json")"
    [[ "$assets" =~ ^[a-f0-9]{40}$ ]]
    printf 'DEV_ROOT=%s\nDEV_RELEASE_ID=%s\nDEV_ASSETS_ID=%s\nDEV_DB_PASSWORD=%s\n' \
        "$root" "$release" "$assets" "$DB_PASSWORD" > "$config/stack.env"
    chown -R 65532:65532 "$root/data"
}

start() {
    local log="$root/state/migration.log"
    # "check" erkennt ein Schema, das neuer als dieses Release ist (Reste eines Feature-Branches).
    if ! { compose run --rm --no-deps -T swu-dev-backend node_modules/typeorm/cli.js migration:run \
            -d runtime/apps/backend/src/database/typeorm-migration.config.js &&
        compose run --rm --no-deps -T swu-dev-backend runtime/apps/backend/src/database/deployment-cli.js check; } > "$log" 2>&1; then
        echo "Dev-Migration fehlgeschlagen, Backend bleibt gestoppt. Protokoll auf dem Server: $log" >&2
        echo "Passt das Schema nicht zum Release: bash $release_dir/scripts/deployment/dev-server.sh refresh-data" >&2
        exit 1
    fi
    compose up -d --wait --wait-timeout 240 --remove-orphans
    ln -sfn "$release_dir" "$root/current"
}

deploy() {
    local previous
    previous="$(readlink "$root/current" || true)"
    write_config
    compose config --quiet
    compose up -d --wait --wait-timeout 120 swu-dev-db swu-dev-redis
    compose rm --stop --force swu-dev-backend
    start
    # Jeder Push auf main liefert ein Release: nur dieses und das vorherige behalten.
    local directory
    for directory in "$root"/releases/*; do
        [[ "$(basename "$directory")" =~ ^[a-f0-9]{40}$ ]] || continue
        [[ "$directory" == "$release_dir" || "$directory" == "$previous" ]] || rm -rf "$directory"
    done
    echo "Dev läuft: $release"
}

drop_import() { dev_psql -d postgres -c 'DROP DATABASE IF EXISTS swu_import WITH (FORCE)'; }

refresh_data() {
    write_config
    compose up -d --wait --wait-timeout 120 swu-dev-db swu-dev-redis
    # Ein Prod-Deployment verlangt exklusiven Datenbankzugriff: nie gleichzeitig kopieren.
    exec 8>>"$prod_root/state/deploy.lock"
    flock -n 8 || { echo 'Prod-Deployment läuft, später erneut versuchen' >&2; exit 1; }
    drop_import
    trap drop_import EXIT
    dev_psql -d postgres -c 'CREATE DATABASE swu_import TEMPLATE template0'
    # Prod wird nur gelesen. Die Rohdaten liegen ausschließlich in swu_import, bis sie anonymisiert sind.
    docker exec "$prod_db" pg_dump -U swuniverse -d swuniverse -Fc --no-owner --no-acl |
        compose exec -T swu-dev-db pg_restore -U swuniverse -d swu_import --no-owner --no-acl --exit-on-error --single-transaction
    exec 8>&-
    dev_psql -d swu_import -v password_hash="$(hash_password "$LOGIN_PASSWORD")" < "$release_dir/scripts/deployment/dev-anonymize.sql"
    compose rm --stop --force swu-dev-backend
    dev_psql -d postgres -c 'DROP DATABASE IF EXISTS swuniverse WITH (FORCE)' -c 'ALTER DATABASE swu_import RENAME TO swuniverse'
    trap - EXIT
    compose exec -T swu-dev-redis redis-cli FLUSHALL
    start
    echo "Dev-Daten erneuert. Passwörter: $config/secrets.env (WEB_PASSWORD für Benutzer dev, LOGIN_PASSWORD für alle Spielkonten)"
    echo 'Admin-Konten:'
    dev_psql -d swuniverse -At -c 'SELECT username FROM users WHERE "isAdmin" AND NOT "isNpc" ORDER BY id'
}

case "${1:-}" in
    deploy) deploy ;;
    refresh-data) refresh_data ;;
    *) echo 'Aufruf: dev-server.sh deploy | refresh-data' >&2; exit 1 ;;
esac
