import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { ProcessAdapter } from './production.mjs';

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

