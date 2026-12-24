import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ProductionDeployment, ProcessAdapter } from './production.mjs';
import { checksum, verifyRelease } from './release-files.mjs';
import { backendEnvironment, environmentFile, maintenanceCaddy, onlineCaddy, systemdUnit } from './host-config.mjs';

const release = 'a'.repeat(40), previousId = 'b'.repeat(40), assetsId = 'c'.repeat(40);
const image = name => 'sha256:' + (name.includes('backend') ? '1' : name.includes('frontend') ? '2' : name.includes('caddy') ? '3' : '4').repeat(64);
class Adapter {
  constructor() { this.calls = []; this.pid = '0'; }
  async run(command, args, options) {
    const call = { command, args, options }; this.calls.push(call);
    if (this.failure?.(call)) throw new Error('simulated failure');
    if (command === 'tar') return new ProcessAdapter().run(command, args, { ...options, timeout: 3000 });
    if (args[0] === 'cp') {
      await fs.mkdir(args.at(-1), { recursive: true });
      await fs.writeFile(path.join(args.at(-1), 'banner.png'), 'banner');
    }
    if (options.output) await fs.writeFile(options.output, args.includes('capture') ? '{}' : 'archive evidence', { mode: 0o600 });
    if (args.includes('label=com.docker.compose.project=swu-mcp')) return this.mcp ? '123456abcdef' : '';
    if (args.includes('{{.Id}}')) return image('backend');
    if (args[0] === 'inspect') {
      const name = args[1];
      return JSON.stringify([{ Image: image(name), State: { Running: name.includes('caddy') },
        NetworkSettings: { Networks: { core_default: { Gateway: '172.18.0.1', IPAddress: '172.18.0.7' } } }, Config: {
        Env: ['DATABASE_URL=postgresql://swuniverse:test@db:5432/swuniverse', 'JWT_SECRET=test'],
        WorkingDir: '/app', Cmd: name.includes('caddy') ? ['caddy', 'run', '--config', '/etc/caddy/deployment/Caddyfile'] : ['node', 'dist/main.js'],
        Labels: { 'com.docker.compose.project': this.project || 'core' },
      }, HostConfig: { RestartPolicy: { Name: 'unless-stopped' } },
      Mounts: name.includes('-db') ? [{ Type: 'volume', Name: 'core_postgres_data', Source: '/data/core', Destination: '/var/lib/postgresql/data' }] :
        name.includes('caddy') ? [{Type:'volume', Name:'core_caddy_data', Destination:'/data'}, {Type:'volume', Name:'core_caddy_config', Destination:'/config'}] : [] }]);
    }
    if (args[0] === 'network') return '[{"IPAM":{"Config":[{"Gateway":"172.18.0.1"}]}}]';
    if (args[0] === 'image' && args[1] === 'inspect') return '4096';
    if (args.includes('psql')) return args.at(-1).includes('pg_database_size') ? '1024' : args.at(-1).includes('count(*)') ? '0' : '';
    if (args.includes('config') && args.includes('json')) return '{"services":{"backend":{"environment":{"DATABASE_URL":"postgresql://swuniverse:test@db:5432/swuniverse"}}}}';
    if (command === 'systemctl') {
      if (args[0] === 'stop') this.pid = '0';
      if (args[0] === 'start') this.pid = '12';
      if (args[0] === 'show') return this.pid;
    }
    if (args[0] === 'port') return '127.0.0.1:15001';
    if (this.existingContainers && args[0] === 'ps' && args.includes('-a')) {
      if (args.some(value => value.includes('^/swuniverse-prod-frontend$'))) return 'swuniverse-prod-frontend';
      if (args.some(value => value.includes('^/swuniverse-prod-backend$'))) return 'swuniverse-prod-backend';
    }
    if (args.includes('verify')) return '{"status":"ok","catalogHash":"catalog","stateHash":"state"}';
    if (args[0] === 'exec' && args.includes('cat')) return 'swuniverse.net { reverse_proxy frontend:5173 }';
    return '';
  }
}
async function releaseFixture(root, id) {
  const directory = path.join(root, 'releases', id);
  await fs.mkdir(directory, { recursive: true });
  const files = {};
  for (const name of ['node/bin/node', 'dist/main.js', 'frontend/index.html', 'frontend/release-id', 'dist/required-migrations.json',
    'runtime/apps/backend/src/database/deployment-cli.js', 'runtime/apps/backend/src/database/typeorm-migration.config.js',
    'runtime/apps/backend/src/database/migration-manifest.js', 'node_modules/@swuniverse/shared/index.js',
    'node_modules/typeorm/cli.js', 'package.json', 'docker-compose.prod.yml']) {
    const file = path.join(directory, name); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, name === 'dist/required-migrations.json' ? '["Fixture1798880400000"]' : name === 'frontend/release-id' ? id : 'fixture');
    files[name] = await checksum(file);
  }
  const assets = path.join(root, 'static-assets', assetsId);
  await fs.mkdir(assets, { recursive: true }); await fs.writeFile(path.join(assets, 'planet.gif'), 'planet');
  const manifest = { formatVersion: 2, runtime: 'host', releaseId: id, assetsId,
    platform: 'linux', arch: 'x64', nodeVersion: 'v24.22.1', files, assetsFiles: { 'planet.gif': await checksum(path.join(assets, 'planet.gif')) } };
  await fs.writeFile(path.join(directory, 'release.json'), JSON.stringify(manifest));
  return { directory, manifest };
}
async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'swu-hybrid-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of ['state', 'config', 'data/alliance-assets', 'proxy']) await fs.mkdir(path.join(root, name), { recursive: true });
  const target = await releaseFixture(root, release), old = await releaseFixture(root, previousId);
  const previous = { ...old.manifest, checkout: old.directory, project: 'core', caddyImage: image('caddy'), bindHost: '172.18.0.1' };
  await fs.writeFile(path.join(root, 'state/active.json'), JSON.stringify(previous)); await fs.symlink(old.directory, path.join(root, 'current'));
  const envFile = path.join(root, 'config/.env.production');
  await fs.writeFile(envFile, 'DB_PASSWORD=p@ss%word\nJWT_SECRET=private\nEMAIL_BLOCKLIST_PEPPER=private\n', { mode: 0o600 });
  const adapter = new Adapter();
  const deployment = new ProductionDeployment({ root, checkout: target.directory, release, envFile, adapter, timeouts: { command: 100, database: 100, health: 1 } });
  deployment.checkHost = async () => {};
  return { root, adapter, deployment, previous, target };
}
const migration = call => call.args.includes('migration:run') && call.options.env.DEPLOYMENT_DATABASE === 'swuniverse';

test('hybrid migration uses a verified backup and rehearsal before one original migration and systemd start', async t => {
  const { root, adapter, deployment } = await fixture(t);
  const backup = await deployment.deploy();
  const backend = await fs.readFile(path.join(root, 'config/backend.env'), 'utf8');
  assert.match(backend, /MULTI_ACCOUNT_IP="true"/);
  assert.match(backend, /MULTI_ACCOUNT_TRUSTED_PROXIES="172\.18\.0\.7"/);
  const index = predicate => adapter.calls.findIndex(predicate);
  assert(index(c => c.command === 'systemctl' && c.args[0] === 'stop') < index(c => c.args.includes('pg_dump')));
  assert(index(c => c.args.includes('pg_restore')) < index(migration));
  assert.equal(adapter.calls.filter(migration).length, 1);
  assert(index(migration) < index(c => c.command === 'systemctl' && c.args[0] === 'start'));
  assert(!adapter.calls.some(c => c.args.includes('seed') || c.args.includes('prune') || c.args.includes('down') || c.command === 'npm'));
  await deployment.verifyBackup();
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state/active.json'))).releaseId, release);
  await assert.rejects(fs.access(path.join(root, 'state/maintenance')));
  assert.equal((await fs.stat(path.join(backup, 'database.dump'))).mode & 0o777, 0o600);
});

test('preflight does not stop services, write a journal or create a backup', async t => {
  const { root, deployment, adapter } = await fixture(t);
  await deployment.preflight({ readOnly: true });
  assert(!adapter.calls.some(c => ['stop', 'up', 'start', 'save'].includes(c.args[0])));
  await assert.rejects(fs.access(path.join(root, 'state/operation.json')));
  await assert.rejects(fs.access(path.join(root, 'backups')));
});

for (const [name, failure] of [
  ['backup', c => c.args.includes('pg_dump')],
  ['restore rehearsal', c => c.args.includes('pg_restore')],
  ['rehearsal migration', c => c.args.includes('migration:run') && c.options.env.DEPLOYMENT_DATABASE !== 'swuniverse'],
  ['original migration', migration],
  ['candidate', c => c.command === 'systemctl' && c.args[0] === 'start'],
  ['health', c => c.args.some(a => a.includes('fetch('))],
]) test(name + ' failure keeps maintenance and recovery evidence', async t => {
  const { root, deployment, adapter, previous } = await fixture(t);
  adapter.failure = failure; await assert.rejects(deployment.deploy());
  await fs.access(path.join(root, 'state/maintenance'));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state/active.json'))).releaseId, previous.releaseId);
  const journal = JSON.parse(await fs.readFile(path.join(root, 'state/operation.json')));
  assert.equal(journal.phase, 'failed'); assert.equal(journal.paused, true);
  if (['backup', 'restore rehearsal', 'rehearsal migration'].includes(name)) assert(!adapter.calls.some(migration));
});

test('failed original migration cannot have its journal replaced by another deploy', async t => {
  const { root, deployment, adapter } = await fixture(t);
  adapter.failure = migration; await assert.rejects(deployment.deploy());
  const file = path.join(root, 'state/operation.json'), before = await fs.readFile(file);
  adapter.failure = undefined; await assert.rejects(deployment.deploy(), /Journal bleibt erhalten/);
  assert.deepEqual(await fs.readFile(file), before);
  await fs.writeFile(path.join(deployment.checkout, 'dist/main.js'), 'corrupt candidate');
  await assert.rejects(deployment.deploy(), /Journal bleibt erhalten/);
  assert.deepEqual(await fs.readFile(file), before);
});

test('tampered assets and another DB project fail before maintenance', async t => {
  const { root, deployment, adapter } = await fixture(t);
  await fs.writeFile(path.join(root, 'static-assets', assetsId, 'planet.gif'), 'tampered');
  await assert.rejects(deployment.deploy(), /Prüfsumme/);
  assert(!adapter.calls.some(c => c.command === 'systemctl' && c.args[0] === 'stop'));
  await fs.writeFile(path.join(root, 'static-assets', assetsId, 'planet.gif'), 'planet');
  adapter.project = 'other'; await assert.rejects(deployment.deploy(), /Compose-Projekt/);
});

test('a broken retry before original migration preserves its previous backup journal', async t => {
  const { root, deployment, adapter } = await fixture(t);
  adapter.failure = call => call.args.includes('pg_dump');
  await assert.rejects(deployment.deploy());
  const journal = path.join(root, 'state/operation.json'), before = await fs.readFile(journal);
  await fs.writeFile(path.join(deployment.checkout, 'dist/main.js'), 'corrupt');
  adapter.failure = undefined;
  await assert.rejects(deployment.deploy(), /Prüfsumme/);
  assert.deepEqual(await fs.readFile(journal), before);
});

test('host restore probes isolated Redis and old app before replacing DB and retains rescue dumps', async t => {
  const { root, adapter, deployment, previous } = await fixture(t);
  const backup = await deployment.deploy(); adapter.calls = [];
  await deployment.restore(backup);
  const probe = adapter.calls.findIndex(c => c.command === 'systemd-run');
  const drop = adapter.calls.findIndex(c => c.args.some(a => a.includes('DROP DATABASE "swuniverse"')));
  assert(probe >= 0 && drop > probe);
  assert(adapter.calls.some(c => c.args.includes('127.0.0.1::6379')));
  await fs.access(path.join(backup, 'pre-restore-current.dump')); await fs.access(path.join(backup, 'pre-restore-uploads.tar.gz'));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state/active.json'))).releaseId, previous.releaseId);
});

test('corrupt backup and a failing previous-app probe do not replace the original DB', async t => {
  const { deployment, adapter } = await fixture(t);
  const backup = await deployment.deploy();
  await fs.writeFile(path.join(backup, 'uploads.tar.gz'), 'corrupt'); adapter.calls = [];
  await assert.rejects(deployment.restore(backup), /Prüfsumme/); assert.equal(adapter.calls.length, 0);
});

test('runtime URL escapes password and systemd/Proxy configuration preserve routes and process boundaries', async t => {
  const { root, deployment } = await fixture(t);
  const env = await backendEnvironment(deployment.envFile, root, release, '172.18.0.1');
  assert.equal(new URL(env.DATABASE_URL).password, 'p%40ss%25word');
  assert(environmentFile({ SMTP_PASS: 'quote" dollar$ slash\\ line\nnext' }).includes('quote\\" dollar$ slash\\\\ line\nnext'));
  const proxy = onlineCaddy({ releaseId: release, assetsId });
  for (const required of ['swu-backend-host:3001', 'wiki:3000', 'matomo-app:80', 'nginx-mailcow:8080', 'try_files', '/srv/static-assets/']) assert(proxy.includes(required));
  const unit = systemdUnit(root);
  assert(unit.includes('User=swuniverse') && unit.includes('KillMode=control-group') && unit.includes('deployment-cli.js check'));
  await verifyRelease(deployment.checkout, release);
});

test('a command that closes stdin rejects undelivered input without crashing the runner', async () => {
  await assert.rejects(new ProcessAdapter().run(process.execPath, ['-e', 'process.exit(0)'], {
    input: 'x'.repeat(2 * 1024 * 1024), timeout: 3000,
  }), /Befehlseingabe/);
  assert.equal(await new ProcessAdapter().run(process.execPath, ['-e', 'process.exit(0)']), '');
});

test('maintenance proxy serves the release maintenance page as 503 and keeps wiki and mail routes', () => {
  const proxy = maintenanceCaddy(release);
  assert(proxy.includes('/srv/releases/' + release + '/frontend/wartung'));
  assert(proxy.includes('error 503') && proxy.includes('Retry-After 60'));
  assert(proxy.includes('wiki:3000') && proxy.includes('matomo-app:80') && proxy.includes('nginx-mailcow:8080'));
  assert.throws(() => maintenanceCaddy('not-a-sha'), /Ungültiger Proxy-Release/);
});

test('installed MCP builds before maintenance, activates after migration and restores its saved image', async t => {
  const { deployment, adapter } = await fixture(t);
  adapter.mcp = true;
  await deployment.preflight({ readOnly: true });
  assert(!adapter.calls.some(c => c.args.includes('build') || c.args.includes('up')));
  adapter.calls = [];
  const backup = await deployment.deploy();
  const build = adapter.calls.findIndex(c => c.args.includes('build'));
  const stop = adapter.calls.findIndex(c => c.args.includes('stop'));
  assert(build >= 0 && build < stop);
  const started = adapter.calls.findIndex(c => c.args.includes('swu-analyst') && c.args.includes('up'));
  assert(started > adapter.calls.findIndex(migration));
  assert.equal(adapter.calls[started].options.env.SWU_MCP_IMAGE, 'swu-analyst:' + release);
  assert(adapter.calls[started].args.includes('--wait'));
  assert(adapter.calls.some(c => c.args.includes('save') && c.args.includes(image('123456abcdef'))));
  adapter.calls = [];
  await deployment.restore(backup);
  assert(adapter.calls.some(c => c.args.includes('tag') && c.args.includes(image('123456abcdef')) &&
    c.args.includes('swu-analyst:' + previousId)));
  assert(!adapter.calls.some(c => c.args.includes('build')));
});

test('failed MCP build leaves the running game online', async t => {
  const { deployment, adapter } = await fixture(t);
  adapter.mcp = true;
  adapter.failure = c => c.args.includes('build');
  await assert.rejects(deployment.deploy(), /simulated failure/);
  assert(!adapter.calls.some(c => c.args.includes('stop') || c.args.includes('up')));
});

const oldBackup = (day, restorable = true) => ({ name: '2020-01-0' + day + 'T10-00-00.000Z-' + '0'.repeat(8) + '-0000-4000-8000-' + '0'.repeat(12), restorable });
async function seedBackups(root, backups) {
  for (const { name, restorable } of backups) {
    await fs.mkdir(path.join(root, 'backups', name), { recursive: true });
    if (restorable) await fs.writeFile(path.join(root, 'backups', name, 'restorable'), 'yes');
  }
}

test('successful deployment keeps five restorable backups, newer incomplete ones and foreign directories', async t => {
  const { root, deployment } = await fixture(t);
  const backups = [oldBackup(1), oldBackup(2, false), oldBackup(3), oldBackup(4), oldBackup(5, false), oldBackup(6), oldBackup(7)];
  await seedBackups(root, [...backups, { name: 'manuell', restorable: true }]);
  const created = path.basename(await deployment.deploy());
  // Neu + 7, 6, 4, 3 sind die fünf wiederherstellbaren; 5 ist unvollständig, aber jünger als 3.
  assert.deepEqual((await fs.readdir(path.join(root, 'backups'))).sort(), [...[3, 4, 5, 6, 7].map(day => oldBackup(day).name), created, 'manuell'].sort());
});

test('failed deployment deletes no backup and a failed cleanup does not cause maintenance', async t => {
  const failed = await fixture(t), backups = [1, 2, 3, 4, 5, 6, 7].map(day => oldBackup(day));
  await seedBackups(failed.root, backups);
  failed.adapter.failure = migration;
  await assert.rejects(failed.deployment.deploy());
  const left = await fs.readdir(path.join(failed.root, 'backups'));
  for (const { name } of backups) assert(left.includes(name));
  const cleanup = await fixture(t);
  cleanup.deployment.pruneBackups = async () => { throw new Error('simulated'); };
  await cleanup.deployment.deploy();
  await assert.rejects(fs.access(path.join(cleanup.root, 'state/maintenance')));
});
