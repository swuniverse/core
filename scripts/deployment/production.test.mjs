import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { ProductionDeployment, ProcessAdapter } from './docker-production.mjs';

test('host lock rejects concurrent launches before their runner starts', { skip: Boolean(spawnSync('flock', []).error) || Boolean(spawnSync('bash', ['--version']).error) }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-lock-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'scripts', 'deployment'), { recursive: true });
  await fs.copyFile(new URL('../../deploy-remote.sh', import.meta.url), path.join(root, 'deploy-remote.sh'));
  await fs.writeFile(path.join(root, 'scripts', 'deployment', 'production.mjs'),
    'import fs from "node:fs";fs.writeFileSync(process.env.DEPLOYMENT_ROOT+"/ready","yes");setTimeout(()=>{},1200);');
  const env = { ...process.env, DEPLOYMENT_ROOT: root, SWU_DEPLOY_LOCK_HELD: '' };
  const first = spawn('bash', [path.join(root, 'deploy-remote.sh')], { env, stdio: 'pipe' });
  const exited = once(first, 'exit');
  for (let index = 0; index < 500; index++) {
    try { await fs.access(path.join(root, 'ready')); break; }
    catch { await new Promise(resolve => setTimeout(resolve, 10)); }
  }
  await fs.access(path.join(root, 'ready'));
  const result = spawnSync('bash', [path.join(root, 'deploy-remote.sh')], { env, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Deployment läuft bereits/);
  assert.equal((await exited)[0], 0);
});

const release = 'a'.repeat(40);
const oldRelease = 'd'.repeat(40);
const backend = 'ghcr.io/swuniverse/core/backend@sha256:' + 'b'.repeat(64);
const frontend = 'ghcr.io/swuniverse/core/frontend@sha256:' + 'c'.repeat(64);
class FakeAdapter {
  constructor() { this.calls = []; this.failure = undefined; }
  async run(command, args, options) {
    const call = { command, args, options };
    this.calls.push(call);
    if (this.failure?.(call)) throw new Error('simulated failure');
    if (options.output) await fs.writeFile(options.output, args.includes('pg_dump') ? 'PGDMP fixture' : args.includes('capture') ? '{}' : 'image fixture', { mode: 0o600 });
    if (command === 'git') {
      if (args[0] === 'rev-parse') return release;
      if (args.includes('rev-parse')) return args.includes('assets') ? 'e'.repeat(40) : 'f'.repeat(40);
      if (args[0] === 'ls-tree') return 'e'.repeat(40) + ' ' + 'f'.repeat(40);
    }
    if (args.includes('inspect')) {
      const format = args[args.indexOf('--format') + 1];
      if (format.includes('compose.project')) return 'core';
      if (format.includes('image.revision')) return release;
      if (format === '{{.Id}}') return args.at(-1).startsWith('sha256:') ? args.at(-1) : 'sha256:' + (args.at(-1).includes('backend') ? '1' : '2').repeat(64);
      if (format.includes('.Image')) return 'sha256:' + (args.at(-1).includes('backend') ? '1' : '2').repeat(64);
      if (format.includes('.State.Running')) return 'false';
    }
    if (args.includes('psql')) return args.at(-1).includes('pg_database_size') ? '1024' : args.at(-1).includes('count(*)') ? '0' : '';
    if (args.includes('config') && args.includes('json')) return '{"services":{"backend":{"environment":{"DATABASE_URL":"postgresql://swuniverse:test@db:5432/swuniverse"}}}}';
    if (args.includes('verify')) return '{"status":"ok","catalogHash":"admin-values-preserved"}';
    return '';
  }
}
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-deployment-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const checkout = path.join(root, 'releases', release);
  const previousCheckout = path.join(root, 'releases', oldRelease);
  await fs.mkdir(checkout, { recursive: true });
  await fs.mkdir(previousCheckout, { recursive: true });
  await fs.mkdir(path.join(root, 'state'));
  await fs.writeFile(path.join(checkout, 'Caddyfile'), 'swuniverse.net { respond "online" }\n');
  await fs.writeFile(path.join(previousCheckout, 'Caddyfile'), 'swuniverse.net { respond "previous" }\n');
  const previous = { formatVersion: 1, releaseId: oldRelease, backendImage: 'sha256:' + '1'.repeat(64),
    frontendImage: 'sha256:' + '2'.repeat(64), checkout: previousCheckout, project: 'core' };
  await fs.writeFile(path.join(root, 'state', 'active.json'), JSON.stringify(previous));
  const envFile = path.join(root, '.env.production');
  await fs.writeFile(envFile, 'DB_PASSWORD=private-do-not-print\n', { mode: 0o600 });
  const adapter = new FakeAdapter();
  const deployment = new ProductionDeployment({ root, checkout, envFile, release, backend, frontend, adapter,
    timeouts: { command: 30, database: 30, health: 1 } });
  return { root, deployment, adapter, previous };
}
const contains = (call, value) => call.args.includes(value);
const originalMigration = call => contains(call, 'migration:run') && contains(call, 'DEPLOYMENT_DATABASE=swuniverse');

test('backup restore and rehearsal precede the sole original migration, health and release', async t => {
  const { root, deployment, adapter } = await fixture(t);
  const backup = await deployment.deploy();
  const calls = adapter.calls;
  const index = predicate => calls.findIndex(predicate);
  assert(index(c => contains(c, 'stop')) < index(c => contains(c, 'pg_dump')));
  assert(index(c => contains(c, 'pg_restore')) < index(originalMigration));
  assert(index(c => contains(c, 'verify')) < index(originalMigration));
  assert.equal(calls.filter(originalMigration).length, 1);
  assert(index(originalMigration) < index(c => contains(c, 'up') && c.args.at(-2) === 'backend'));
  assert(calls.every(c => !contains(c, 'prune') && !contains(c, 'seed') && !contains(c, 'down')));
  assert(calls.filter(c => contains(c, 'migrate')).every(c => c.options.env.BACKEND_IMAGE === backend));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state', 'active.json'), 'utf8')).releaseId, release);
  await assert.rejects(fs.access(path.join(root, 'state', 'maintenance')));
  assert.equal((await fs.stat(path.join(backup, 'database.dump'))).mode & 0o777, 0o600);
});

test('repeated deployment retains the successful release as rollback target', async t => {
  const { deployment } = await fixture(t);
  await deployment.deploy();
  const second = await deployment.deploy();
  assert.equal(JSON.parse(await fs.readFile(path.join(second, 'previous.json'), 'utf8')).releaseId, release);
});

for (const [name, predicate] of [
  ['backup', c => contains(c, 'pg_dump')],
  ['backup restoration', c => contains(c, 'pg_restore')],
  ['rehearsal migration', c => contains(c, 'migration:run')],
  ['rehearsal integrity', c => contains(c, 'verify')],
  ['original migration', originalMigration],
  ['healthcheck timeout', c => contains(c, 'backend') && contains(c, '-e') && c.args.some(a => a.includes('fetch('))],
  ['asset integrity', c => c.args.some(a => a.includes('sha256sum -c'))],
]) {
  test(name + ' failure retains maintenance, rollback manifest and images', async t => {
    const { root, deployment, adapter, previous } = await fixture(t);
    adapter.failure = predicate;
    await assert.rejects(deployment.deploy());
    await fs.access(path.join(root, 'state', 'maintenance'));
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'state', 'active.json'), 'utf8')), previous);
    assert(adapter.calls.some(c => contains(c, 'stop')));
    assert(adapter.calls.every(c => !contains(c, 'prune') && !contains(c, 'seed')));
    if (['backup', 'backup restoration', 'rehearsal migration', 'rehearsal integrity'].includes(name))
      assert(!adapter.calls.some(originalMigration));
  });
}

test('preflight errors leave the existing service and traffic alone', async t => {
  const { root, deployment, adapter } = await fixture(t);
  deployment.backend = 'ghcr.io/swuniverse/core/backend:latest';
  await assert.rejects(deployment.deploy(), /unveränderliche/);
  assert(!adapter.calls.some(c => contains(c, 'stop') || contains(c, 'up') || contains(c, 'pg_dump')));
  await assert.rejects(fs.access(path.join(root, 'state', 'maintenance')));
});

test('a different existing compose project cannot create another database volume', async t => {
  const { deployment, adapter } = await fixture(t);
  const run = adapter.run.bind(adapter);
  adapter.run = (command, args, options) => args.some(a => a.includes('compose.project')) ? Promise.resolve('other-project') : run(command, args, options);
  await assert.rejects(deployment.deploy(), /Compose-Projekt/);
  assert(!adapter.calls.some(c => contains(c, 'up')));
});

test('restore checks dump and image hashes, restores a copy before replacing original, and opens the old release', async t => {
  const { root, deployment, adapter, previous } = await fixture(t);
  const backup = await deployment.deploy();
  adapter.calls = [];
  await deployment.restore(backup);
  assert.equal(adapter.calls.filter(c => contains(c, 'pg_restore')).length, 2);
  assert(adapter.calls.findIndex(c => contains(c, 'pg_restore')) <
    adapter.calls.findIndex(c => contains(c, 'psql') && c.args.at(-1).startsWith('DROP DATABASE "swuniverse"')));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state', 'active.json'), 'utf8')).releaseId, previous.releaseId);
  await assert.rejects(fs.access(path.join(root, 'state', 'maintenance')));
});

test('damaged backup is rejected before original database changes', async t => {
  const { deployment, adapter } = await fixture(t);
  const backup = await deployment.deploy();
  await fs.appendFile(path.join(backup, 'database.dump'), 'tampered');
  adapter.calls = [];
  await assert.rejects(deployment.restore(backup), /Prüfsumme/);
  assert.equal(adapter.calls.length, 0);
});

test('process adapter kills timed out process groups and preserves an error status', async () => {
  const adapter = new ProcessAdapter();
  await assert.rejects(adapter.run(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeout: 30 }), /Zeitlimit/);
});

test('process adapter streams private evidence files rather than exposing dump data', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-deployment-process-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const output = path.join(root, 'private.dump');
  const adapter = new ProcessAdapter();
  assert.equal(await adapter.run(process.execPath, ['-e', 'process.stdout.write("private dump")'], { output }), '');
  assert.equal(await fs.readFile(output, 'utf8'), 'private dump');
  assert.equal(await adapter.run(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { inputFile: output }), 'private dump');
  assert.equal((await fs.stat(output)).mode & 0o777, 0o600);
});

test('first-rollout legacy compatibility gates scheduler registration, HTTP and sockets without changing old data', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-legacy-gate-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const adapter = new ProcessAdapter();
  const source = [
    'const assert=require("node:assert/strict");const fs=require("node:fs");',
    'const {NestFactory}=require("@nestjs/core");let middleware;let initialized=0;',
    'class NpcAccountService {async onModuleInit(){initialized++;}}const npc=new NpcAccountService();',
    'NestFactory.create=async()=>({use:fn=>{middleware=fn},container:{getModules:()=>new Map([["root",{providers:new Map([["npc",{instance:npc}]])}]])}});',
    'require("./scripts/deployment/legacy-gate.cjs");',
    'const {SchedulerOrchestrator}=require("@nestjs/schedule/dist/scheduler.orchestrator");',
    'const scheduler=new SchedulerOrchestrator({});let calls=0;',
    'scheduler.addCron(()=>calls++,{name:"cron"});scheduler.addInterval(()=>calls++,1,"interval");scheduler.addTimeout(()=>calls++,1,"timeout");',
    'fs.writeFileSync(process.env.DEPLOYMENT_STATE_DIR+"/maintenance","paused");',
    'scheduler.cronJobs.cron.target();scheduler.intervals.interval.target();scheduler.timeouts.timeout.target();assert.equal(calls,0);',
    'const {Server}=require("socket.io");const ns=new Server().of("/game");let blocked;',
    'ns._fns[0]({},error=>blocked=error);assert.equal(blocked.message,"DEPLOYMENT_MAINTENANCE");',
    '(async()=>{await NestFactory.create();await npc.onModuleInit();assert.equal(initialized,0);let status;let next=0;',
    'middleware({method:"OPTIONS",path:"/api/probe"},{setHeader(){},status:value=>({json(){status=value}})},()=>next++);assert.equal(status,503);',
    'middleware({method:"GET",path:"/api/factions"},{},()=>next++);assert.equal(next,1);',
    'fs.unlinkSync(process.env.DEPLOYMENT_STATE_DIR+"/maintenance");',
    'scheduler.cronJobs.cron.target();scheduler.intervals.interval.target();scheduler.timeouts.timeout.target();assert.equal(calls,3);',
    'await new Promise(resolve=>setTimeout(resolve,1100));assert.equal(initialized,1);',
    'console.log("legacy gate verified");})().catch(()=>process.exit(1));',
  ].join('\n');
  assert.equal(await adapter.run(process.execPath, ['-e', source], { env: { DEPLOYMENT_STATE_DIR: root } }), 'legacy gate verified');
});

test('failure while saving the release leaves the gate closed and restores the active pointer', async t => {
  const { root, deployment, previous } = await fixture(t);
  const writeFile = fs.writeFile.bind(fs);
  t.mock.method(fs, 'writeFile', async (file, content, options) => {
    if (String(file).includes('operation.json.') && String(content).includes('"phase":"complete"'))
      throw new Error('simulated state disk error');
    return writeFile(file, content, options);
  });
  await assert.rejects(deployment.deploy(), /state disk/);
  await fs.access(path.join(root, 'state', 'maintenance'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'state', 'active.json'), 'utf8')), previous);
});

test('cancellation stops a named migration runner and never opens traffic', async t => {
  const { root, deployment, adapter } = await fixture(t);
  const run = adapter.run.bind(adapter);
  adapter.run = async (command, args, options) => {
    if (originalMigration({ args })) {
      deployment.cancelled = true;
      throw new Error('simulated termination');
    }
    return run(command, args, options);
  };
  await assert.rejects(deployment.deploy(), /termination/);
  await fs.access(path.join(root, 'state', 'maintenance'));
  assert(adapter.calls.some(c => contains(c, 'rm') && c.args.some(a => a.startsWith('swu-deployment-'))));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state', 'operation.json'), 'utf8')).phase, 'failed');
});

test('legacy bootstrap fence operates on the actual Nest provider container', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-legacy-nest-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'maintenance'), 'paused');
  const source = [
    'const fs=require("node:fs");const assert=require("node:assert/strict");',
    'const {Injectable,Module}=require("@nestjs/common");const {NestFactory}=require("@nestjs/core");',
    'require("./scripts/deployment/legacy-gate.cjs");let initialized=0;',
    'class NpcAccountService {async onModuleInit(){initialized++;}}Injectable()(NpcAccountService);',
    'class FixtureModule {}Module({providers:[NpcAccountService]})(FixtureModule);',
    '(async()=>{const app=await NestFactory.create(FixtureModule,{logger:false});await app.init();',
    'assert.equal(initialized,0);fs.unlinkSync(process.env.DEPLOYMENT_STATE_DIR+"/maintenance");',
    'await new Promise(resolve=>setTimeout(resolve,1100));assert.equal(initialized,1);await app.close();',
    'console.log("actual Nest legacy gate verified");})().catch(()=>process.exit(1));',
  ].join('\n');
  const adapter = new ProcessAdapter();
  assert.equal(await adapter.run(process.execPath, ['-e', source], { env: { DEPLOYMENT_STATE_DIR: root } }), 'actual Nest legacy gate verified');
});

test('a failed candidate cannot overwrite recovery evidence with a new deployment', async t => {
  const { root, deployment, adapter } = await fixture(t);
  adapter.failure = c => contains(c, 'backend') && contains(c, '-e') && c.args.some(a => a.includes('fetch('));
  await assert.rejects(deployment.deploy());
  const operation = await fs.readFile(path.join(root, 'state', 'operation.json'), 'utf8');
  const retry = new ProductionDeployment({ root, checkout: deployment.checkout, envFile: deployment.envFile,
    release, backend, frontend, adapter, timeouts: { health: 1 } });
  adapter.calls = []; adapter.failure = undefined;
  await assert.rejects(retry.deploy(), /ausdrücklich rücksichern/);
  assert.equal(adapter.calls.length, 0);
  assert.equal(await fs.readFile(path.join(root, 'state', 'operation.json'), 'utf8'), operation);
});

test('a failed backup may be retried because original migrations never started', async t => {
  const { root, deployment, adapter } = await fixture(t);
  adapter.failure = c => contains(c, 'pg_dump');
  await assert.rejects(deployment.deploy());
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'state', 'operation.json'), 'utf8')).failedPhase, 'backup');
  const retry = new ProductionDeployment({ root, checkout: deployment.checkout, envFile: deployment.envFile,
    release, backend, frontend, adapter, timeouts: { health: 1 } });
  adapter.failure = undefined;
  await retry.deploy();
  await assert.rejects(fs.access(path.join(root, 'state', 'maintenance')));
});

test('restore probes previous application and assets with isolated Redis before replacing any original data', async t => {
  const { deployment, adapter } = await fixture(t);
  const backup = await deployment.deploy();
  adapter.calls = [];
  adapter.failure = c => c.command === 'docker' && contains(c, 'exec') && c.args.some(a => a.startsWith('swu-probe-backend-'));
  await assert.rejects(deployment.restore(backup), /Wiederherstellungskopie/);
  assert(!adapter.calls.some(c => c.args.some(a => a.startsWith('DROP DATABASE "swuniverse"'))));
  assert(adapter.calls.some(c => contains(c, 'rm') && c.args.some(a => a.startsWith('swu-probe-redis-'))));
  const started = adapter.calls.find(c => c.options.env?.REDIS_URL?.includes('swu-probe-redis-'));
  assert(started);
  assert.equal(started.options.env.SMTP_HOST, '');
  assert(started.options.env.DATABASE_URL.includes('swu_probe_'));
});

test('restore asset failure leaves the original DB intact', async t => {
  const { deployment, adapter } = await fixture(t);
  const backup = await deployment.deploy();
  adapter.calls = [];
  adapter.failure = c => contains(c, 'run') && contains(c, '--entrypoint') && c.args.some(a => a.includes('sha256sum -c'));
  await assert.rejects(deployment.restore(backup));
  assert(!adapter.calls.some(c => c.args.some(a => a.startsWith('DROP DATABASE "swuniverse"'))));
});

test('cancellation before maintenance leaves the old application serving', async t => {
  const { root, deployment, adapter } = await fixture(t);
  const run = adapter.run.bind(adapter);
  adapter.run = async (command, args, options) => {
    const result = await run(command, args, options);
    if (contains({args}, 'save')) deployment.cancelled = true;
    return result;
  };
  await assert.rejects(deployment.deploy(), /abgebrochen/);
  await assert.rejects(fs.access(path.join(root, 'state', 'maintenance')));
  assert(!adapter.calls.some(c => contains(c, 'stop') || contains(c, 'up')));
});
