import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parse } from 'dotenv';
export const serviceUser = 'swuniverse-backend';

export async function backendEnvironment(file, root, release, bindHost) {
  const values = parse(await fs.readFile(file));
  for (const key of ['DB_PASSWORD', 'JWT_SECRET', 'EMAIL_BLOCKLIST_PEPPER']) {
    if (!values[key] || values[key] === 'CHANGE_ME') throw new Error('Produktionskonfiguration unvollständig: ' + key);
  }
  const database = new URL('postgresql://127.0.0.1:5432/swuniverse');
  database.username = 'swuniverse'; database.password = encodeURIComponent(values.DB_PASSWORD);
  return { ...values, NODE_ENV: 'production', TZ: values.GAME_TIMEZONE || 'Europe/Berlin',
    GAME_TIMEZONE: values.GAME_TIMEZONE || 'Europe/Berlin', DATABASE_URL: database.href,
    REDIS_URL: 'redis://127.0.0.1:6379', RELEASE_ID: release, APP_VERSION: release.slice(0, 12), PORT: '3001', BIND_HOST: bindHost,
    DEPLOYMENT_STATE_DIR: path.join(root, 'state'), ALLIANCE_ASSET_DIR: path.join(root, 'data', 'alliance-assets') };
}

export function environmentFile(values) {
  return Object.entries(values).map(([key, value]) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || String(value).includes('\0')) throw new Error('Ungültiger Umgebungswert');
    return key + '="' + String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
  }).join('\n') + '\n';
}

export function systemdUnit(root) {
  if (!/^\/[\w/.-]+$/.test(root)) throw new Error('Deployment-Pfad enthält nicht unterstützte Zeichen');
  return `[Unit]
Description=Star Wars Universe backend
After=network-online.target docker.service
Wants=network-online.target
Requires=docker.service

[Service]
Type=simple
User=${serviceUser}
Group=${serviceUser}
WorkingDirectory=${root}/current
EnvironmentFile=${root}/config/backend.env
ExecStartPre=${root}/current/node/bin/node runtime/apps/backend/src/database/deployment-cli.js check
ExecStart=${root}/current/node/bin/node dist/main.js
Restart=on-failure
RestartSec=5
TimeoutStopSec=60
KillMode=control-group
UMask=0027
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=${root}/releases ${root}/state
ReadWritePaths=${root}/data

[Install]
WantedBy=multi-user.target
`;
}

// Nebendienste im Netz swuniverse_proxy bzw. mailcow; bleiben auch im Wartungsmodus erreichbar.
const SIDE_HOSTS = `mcp.swuniverse.net {
 handle /mcp {
  request_body {
   max_size 64KB
  }
  reverse_proxy swu-analyst:8080
 }
 handle {
  respond 404
 }
}
dev.swuniverse.net {
 reverse_proxy swu-dev-web:80
}
wiki.swuniverse.net {
 reverse_proxy wiki:3000
}
matomo.swuniverse.net {
 reverse_proxy matomo-app:80
}
mail.swuniverse.net, autodiscover.swuniverse.net, autoconfig.swuniverse.net {
 reverse_proxy nginx-mailcow:8080
}
`;

export function onlineCaddy(manifest) {
  if (!/^[a-f0-9]{40}$/.test(manifest.releaseId) || !/^[a-f0-9]{40}$/.test(manifest.assetsId)) throw new Error('Ungültiger Proxy-Release');
  const frontend = '/srv/releases/' + manifest.releaseId + '/frontend';
  return `swuniverse.net {
 encode zstd gzip
 handle /api/* {
  reverse_proxy swu-backend-host:3001
 }
 handle /socket.io/* {
  reverse_proxy swu-backend-host:3001
 }
 @bundle {
  path /assets/*
  file {
   root ${frontend}
  }
 }
 handle @bundle {
  root * ${frontend}
  header Cache-Control "public, max-age=31536000, immutable"
  file_server
 }
 handle_path /assets/* {
  root * /srv/static-assets/${manifest.assetsId}
  header Cache-Control "public, max-age=86400, stale-while-revalidate=604800"
  file_server
 }
 handle {
  root * ${frontend}
  header Cache-Control no-cache
  try_files {path} /index.html
  file_server
 }
}
${SIDE_HOSTS}`;
}

export function maintenanceCaddy(releaseId) {
  if (!/^[a-f0-9]{40}$/.test(releaseId)) throw new Error('Ungültiger Proxy-Release');
  const frontend = '/srv/releases/' + releaseId + '/frontend';
  return `swuniverse.net {
 handle /wartung/* {
  root * ${frontend}
  header Cache-Control "public, max-age=300"
  file_server
 }
 handle {
  error 503
 }
 handle_errors {
  header Retry-After 60
  header Cache-Control no-store
  root * ${frontend}/wartung
  rewrite * /index.html
  file_server
 }
}
${SIDE_HOSTS}`;
}
