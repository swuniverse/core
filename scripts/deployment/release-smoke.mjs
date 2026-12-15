import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { verifyRelease } from './release-files.mjs';
import { ProcessAdapter } from './docker-production.mjs';

const release = path.resolve(process.argv[2]);
const manifest = await verifyRelease(release);
const database = new URL(process.env.DATABASE_URL || '');
if (database.pathname !== '/swu_release_test' || !['localhost', '127.0.0.1'].includes(database.hostname)) throw new Error('Smoke-Test ausschließlich auf lokaler swu_release_test-DB');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-release-smoke-'));
const node = process.env.RELEASE_SMOKE_NODE || path.join(release, 'node/bin/node');
const runner = new ProcessAdapter();
const listener = net.createServer();
await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const env = { ...process.env, NODE_ENV: 'production', RELEASE_ID: manifest.releaseId, BIND_HOST: '127.0.0.1', PORT: String(port),
  DEPLOYMENT_STATE_DIR: temporary, ALLIANCE_ASSET_DIR: path.join(temporary, 'uploads'), SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
const options = { cwd: release, env, timeout: 180000, log: path.join(temporary, 'stderr.log') };
const cli = 'runtime/apps/backend/src/database/deployment-cli.js';
let backend, exited;
try {
  await fs.writeFile(path.join(temporary, 'maintenance'), 'release-test');
  await runner.run(node, ['node_modules/typeorm/cli.js', 'migration:run', '-d', 'runtime/apps/backend/src/database/typeorm-migration.config.js'],
    { ...options, output: path.join(temporary, 'migrations.log') });
  const repeat = await runner.run(node, ['node_modules/typeorm/cli.js', 'migration:run', '-d', 'runtime/apps/backend/src/database/typeorm-migration.config.js'], options);
  if (!repeat.includes('No migrations are pending')) throw new Error('Wiederholte Migration nicht leer');
  await runner.run(node, [cli, 'check'], options);
  const baseline = path.join(temporary, 'before.json');
  await runner.run(node, [cli, 'capture'], { ...options, output: baseline });
  const before = JSON.parse(await runner.run(node, [cli, 'verify', baseline], options));
  const stdout = await fs.open(path.join(temporary, 'backend.log'), 'w', 0o600);
  backend = spawn(node, ['dist/main.js'], { cwd: release, env, detached: true, stdio: ['ignore', stdout.fd, stdout.fd] });
  await stdout.close(); exited = once(backend, 'exit');
  const address = 'http://127.0.0.1:' + port;
  let ready = false;
  for (let index = 0; index < 120; index++) {
    if (backend.exitCode !== null) throw new Error('Backend beim Start beendet');
    try {
      const response = await fetch(address + '/api/health/ready', { signal: AbortSignal.timeout(2000) });
      const body = await response.json();
      if (response.ok && body.status === 'ok' && body.release === manifest.releaseId) { ready = true; break; }
    } catch { /* startup */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('Readiness fehlgeschlagen');
  for (const [url, method] of [['/api/factions', 'GET'], ['/api/admin/game-data', 'GET'], ['/api/factions', 'OPTIONS']]) {
    const response = await fetch(address + url, { method, signal: AbortSignal.timeout(3000), headers: {
      Origin: 'https://swuniverse.net', 'Access-Control-Request-Method': 'POST' } });
    if (response.status !== 503 || (await response.json()).code !== 'DEPLOYMENT_MAINTENANCE') throw new Error('Wartungssperre fehlgeschlagen');
  }
  const after = JSON.parse(await runner.run(node, [cli, 'verify', baseline], options));
  if (before.catalogHash !== after.catalogHash || before.stateHash !== after.stateHash) throw new Error('Start unter Sperre verändert Spielwerte');
  await fs.unlink(path.join(temporary, 'maintenance'));
  if (!(await fetch(address + '/api/factions', { signal: AbortSignal.timeout(3000) })).ok) throw new Error('Freigabe ohne Neustart fehlgeschlagen');
  console.log('Fertiges Release: Migration, Wiederholung, Start, Readiness, API/OPTIONS-Sperre, unveränderter Zustand und Freigabe bestanden');
  console.log('Nachweise: ' + temporary);
} finally {
  if (backend && backend.exitCode === null) {
    try { process.kill(-backend.pid, 'SIGTERM'); } catch { /* already exited */ }
    const timer = setTimeout(() => { try { process.kill(-backend.pid, 'SIGKILL'); } catch { /* exited */ } }, 5000).unref();
    await exited; clearTimeout(timer);
  }
}
