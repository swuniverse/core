// Runs only inside the disposable Linux host created by rehearsal-linux.sh.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ProductionDeployment, ProcessAdapter } from './production.mjs';
import { checksum, verifyRelease } from './release-files.mjs';
import { installHost } from './install-host.mjs';
import { systemdUnit, serviceUser } from './host-config.mjs';
import { readRehearsalSite } from './rehearsal-http.mjs';

if (process.env.SWU_ISOLATED_REHEARSAL !== '1') throw new Error('Isolierter Prüflauf erforderlich');
await fs.access('/run/swu-rehearsal');
await fs.access('/.dockerenv');
const root = '/opt/swuniverse', source = '/work/release', runner = new ProcessAdapter();
const original = await verifyRelease(source);
const id = original.releaseId, checkout = root + '/releases/' + id;
// Reset only fixtures inside this dedicated container and its own Docker daemon.
const fixtureIds = await runner.run('docker', ['ps', '-aq', '--filter', 'label=com.docker.compose.project=core'], { cwd: '/work' });
if (fixtureIds) await runner.run('docker', ['rm', '-f', ...fixtureIds.split('\n')], { cwd: '/work' });
for (const name of ['core_postgres_data', 'core_caddy_data', 'core_caddy_config']) await runner.run('docker', ['volume', 'rm', name], { cwd: '/work' }).catch(() => {});
for (const name of ['core_default', 'mailcowdockerized_mailcow-network', 'swuniverse_proxy']) await runner.run('docker', ['network', 'rm', name], { cwd: '/work' }).catch(() => {});
await fs.rm(root, { recursive: true, force: true });
await fs.mkdir(root, { recursive: true });
const run = (command, args, options = {}) => runner.run(command, args, { cwd: root, timeout: 180000, ...options });
for (const directory of ['core', 'releases', 'state', 'proxy', 'config', 'static-assets', 'data/alliance-assets']) await fs.mkdir(path.join(root, directory), { recursive: true });
await fs.cp(source, checkout, { recursive: true });
// A tiny, real graphic fixture keeps the host/process rehearsal independent of asset size.
const fixtureAsset = 'planets/205.gif';
const assetDirectory = root + '/static-assets/' + original.assetsId;
await fs.mkdir(path.join(assetDirectory, 'planets'), { recursive: true });
await fs.copyFile('/work/205.gif', path.join(assetDirectory, fixtureAsset));
const manifest = { ...original, assetsFiles: { [fixtureAsset]: await checksum(path.join(assetDirectory, fixtureAsset)) } };
await fs.writeFile(checkout + '/release.json', JSON.stringify(manifest));
await fs.writeFile(root + '/config/.env.production', 'DB_PASSWORD=test\nJWT_SECRET=rehearsal-secret\nEMAIL_BLOCKLIST_PEPPER=rehearsal-pepper\n', { mode: 0o600 });
await fs.writeFile(root + '/core/.env.production', 'DB_PASSWORD=test\n');
await fs.writeFile(root + '/state/maintenance', 'initial-fixture');
await fs.writeFile(root + '/proxy/Caddyfile', `{
 auto_https off
}
http://swuniverse.net {
 handle /api/* {
  reverse_proxy backend:3001
 }
 handle {
  reverse_proxy frontend:5173
 }
}
`);
for (const name of ['mailcowdockerized_mailcow-network', 'swuniverse_proxy']) await run('docker', ['network', 'create', name]);
await fs.writeFile('/work/Dockerfile.backend', 'FROM node:24.22.1-bookworm-slim\nWORKDIR /app\nCOPY . .\nCMD ["node", "dist/main.js"]\n');
await run('docker', ['build', '-f', '/work/Dockerfile.backend', '-t', 'swu-fixture-backend', source]);
await fs.mkdir('/work/frontend-context', { recursive: true });
await fs.cp(source + '/frontend', '/work/frontend-context/frontend', { recursive: true });
await fs.writeFile('/work/frontend-context/Caddyfile', ':5173 {\n root * /srv\n file_server\n}\n');
await fs.writeFile('/work/frontend-context/Dockerfile', 'FROM caddy:2-alpine\nCOPY frontend /srv\nCOPY Caddyfile /etc/caddy/Caddyfile\nRUN cd /srv && sha256sum index.html > assets.sha256\n');
await run('docker', ['build', '-t', 'swu-fixture-frontend', '/work/frontend-context']);
const environment = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://swuniverse:test@db:5432/swuniverse', REDIS_URL: 'redis://redis:6379',
  JWT_SECRET: 'rehearsal-secret', EMAIL_BLOCKLIST_PEPPER: 'rehearsal-pepper', RELEASE_ID: id, SMTP_HOST: '', DEPLOYMENT_STATE_DIR: '/app/deployment-state' };
const legacy = { services: {
  db: { image: 'postgres:16-alpine', container_name: 'swuniverse-prod-db', environment: { POSTGRES_DB: 'swuniverse', POSTGRES_USER: 'swuniverse', POSTGRES_PASSWORD: 'test' },
    command: ['postgres', '-c', 'timezone=Europe/Berlin', '-c', 'log_timezone=Europe/Berlin'], volumes: ['postgres_data:/var/lib/postgresql/data'], ports: ['127.0.0.1:5432:5432'],
    healthcheck: { test: ['CMD-SHELL', 'pg_isready -U swuniverse'], interval: '1s', timeout: '5s', retries: 30 } },
  redis: { image: 'redis:7', container_name: 'swuniverse-prod-redis', ports: ['127.0.0.1:6379:6379'] },
  backend: { image: 'swu-fixture-backend', container_name: 'swuniverse-prod-backend', environment, init: true, restart: 'unless-stopped', ports: ['127.0.0.1:3001:3001'],
    volumes: [root + '/state:/app/deployment-state:ro'] },
  frontend: { image: 'swu-fixture-frontend', container_name: 'swuniverse-prod-frontend', restart: 'unless-stopped' },
  caddy: { image: 'caddy:2-alpine', container_name: 'swuniverse-prod-caddy', command: ['caddy', 'run', '--config', '/etc/caddy/deployment/Caddyfile'],
    volumes: [root + '/proxy:/etc/caddy/deployment:ro', 'caddy_data:/data', 'caddy_config:/config'], ports: ['80:80', '443:443'], networks: ['default', 'mailcow', 'proxy'] },
}, volumes: { postgres_data: {}, caddy_data: {}, caddy_config: {} }, networks: {
  mailcow: { external: true, name: 'mailcowdockerized_mailcow-network' }, proxy: { external: true, name: 'swuniverse_proxy' },
} };
const oldFile = root + '/core/docker-compose.prod.yml';
await fs.writeFile(oldFile, JSON.stringify(legacy));
const compose = args => run('docker', ['compose', '-p', 'core', '-f', oldFile, ...args]);
await compose(['up', '-d', '--wait', 'db', 'redis', 'frontend', 'caddy']);
const node = checkout + '/node/bin/node';
await run(node, ['node_modules/typeorm/cli.js', 'migration:run', '-d', 'runtime/apps/backend/src/database/typeorm-migration.config.js'], {
  cwd: checkout, env: { DATABASE_URL: 'postgresql://swuniverse:test@127.0.0.1:5432/swuniverse' }, output: '/work/fresh-migrations.log' });
await compose(['up', '-d', 'backend']);
for (let attempt = 0; attempt < 120; attempt++) {
  try { if ((await fetch('http://127.0.0.1:3001/api/health/ready')).ok) break; } catch { /* starting */ }
  if (attempt === 119) throw new Error('Fixture backend did not start');
  await new Promise(resolve => setTimeout(resolve, 500));
}
await fs.unlink(root + '/state/maintenance');
await new Promise(resolve => setTimeout(resolve, 1500));
// Preserve one real writable file independently of the immutable application image.
await run('docker', ['exec', 'swuniverse-prod-backend', 'sh', '-c', 'mkdir -p /app/data/alliance-assets; printf banner > /app/data/alliance-assets/fixture.png']);
const oldVolume = JSON.parse(await run('docker', ['inspect', 'swuniverse-prod-db']))[0].Mounts[0].Source;
process.chdir(checkout);
if (process.env.SWU_REHEARSAL_ARM_HOST === '1') {
  // Only local ARM/binfmt rehearsals need fixture setup; native x64 CI exercises installHost itself.
  await run('getent', ['passwd', serviceUser]).catch(() => run('useradd', ['--system', '--user-group', '--shell', '/usr/sbin/nologin', serviceUser]));
  for (const directory of [root, root + '/releases', root + '/state', root + '/data']) {
    await run('chown', ['root:' + serviceUser, directory]); await fs.chmod(directory, 0o750);
  }
  await fs.writeFile('/etc/systemd/system/swuniverse-backend.service', systemdUnit(root));
  await run('systemctl', ['daemon-reload']);
} else await installHost(root);
class RehearsalDeployment extends ProductionDeployment {
  reloadProxy(configuration) {
    const http = configuration.replace(/^swuniverse\.net/gm, 'http://swuniverse.net');
    return super.reloadProxy(http.trimStart().startsWith('{') ? http : '{\n auto_https off\n}\n' + http);
  }
  command(command, args, options) {
    // Local ARM Docker hosts exercise x64 Node through binfmt. Native x64 CI uses the real guard.
    if (process.env.SWU_REHEARSAL_ARM_HOST === '1' && command === 'uname' && args[0] === '-m') return Promise.resolve('x86_64');
    return super.command(command, args, options);
  }
}
const options = { root, checkout, release: id, envFile: root + '/config/.env.production', timeouts: { command: 120000, database: 300000, health: 60000 } };
const first = new RehearsalDeployment(options);
await first.preflight({ readOnly: true });
assert.equal(await run('systemctl', ['show', 'swuniverse-backend.service', '--property=MainPID', '--value']), '0');
const backup = await first.deploy();
assert.equal(JSON.parse(await fs.readFile(root + '/state/active.json')).runtime, 'host');
assert.equal(await fs.readFile(root + '/data/alliance-assets/fixture.png', 'utf8'), 'banner');
assert.equal(JSON.parse(await run('docker', ['inspect', 'swuniverse-prod-db']))[0].Mounts[0].Source, oldVolume);
await first.restore(backup);
assert.equal(JSON.parse(await fs.readFile(root + '/state/active.json')).runtime, 'docker');
assert.equal(await run('systemctl', ['show', 'swuniverse-backend.service', '--property=MainPID', '--value']), '0');
assert.equal(await fs.readFile(root + '/data/alliance-assets/fixture.png', 'utf8'), 'banner');
const second = new RehearsalDeployment(options);
await second.deploy();
const third = new RehearsalDeployment(options);
const hostBackup = await third.deploy();
await third.restore(hostBackup);
assert.equal(JSON.parse(await fs.readFile(root + '/state/active.json')).runtime, 'host');
assert.equal(JSON.parse(await run('docker', ['inspect', 'swuniverse-prod-db']))[0].Mounts[0].Source, oldVolume);
const proxy = await fs.readFile(root + '/proxy/Caddyfile', 'utf8');
assert(proxy.includes('wiki:3000') && proxy.includes('nginx-mailcow:8080'));
const response = await readRehearsalSite('/');
assert.equal(response.status, 200, `Frontend HTTP ${response.status}: ${response.body.toString('utf8', 0, 300)}`);
assert(response.body.equals(await fs.readFile(checkout + '/frontend/index.html')),
  `Caddy frontend differs from the compiled index.html (${response.body.length} bytes, ${response.headers['content-type'] || 'no content type'}): ${response.body.toString('utf8', 0, 300)}`);
const asset = await readRehearsalSite('/assets/' + fixtureAsset);
assert.equal(asset.status, 200, `Graphic HTTP ${asset.status}: ${asset.body.toString('utf8', 0, 300)}`);
assert(asset.body.equals(await fs.readFile(path.join(assetDirectory, fixtureAsset))), 'Caddy graphic differs from the release fixture');
assert.match(asset.headers['cache-control'] || '', /max-age=86400/);
await run('systemctl', ['restart', 'swuniverse-backend.service']);
await third.health();
console.log('REAL LINUX REHEARSAL PASSED: Docker→systemd, DB volume, backups, Docker restore, repeated host deploy, isolated previous app, host restore, proxy/static assets, uploads, systemd restart');
