import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const rehearsal = new URL('./rehearsal-linux.sh', import.meta.url).pathname;

async function fixture(t, mode) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-rehearsal-boot-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const bin = path.join(directory, 'bin');
  await fs.mkdir(bin);
  const calls = path.join(directory, 'calls');
  const state = path.join(directory, 'attempts');
  const logs = path.join(directory, 'logs');
  await fs.writeFile(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.BOOT_CALLS, JSON.stringify(args) + '\\n');
if (args[0] === 'exec' && args.includes('systemctl') && args.includes('show')) {
  const count = fs.existsSync(process.env.BOOT_STATE) ? Number(fs.readFileSync(process.env.BOOT_STATE, 'utf8')) : 0;
  fs.writeFileSync(process.env.BOOT_STATE, String(count + 1));
  if (['slow', 'docker-fail'].includes(process.env.BOOT_MODE) && count >= 3) {
    console.log('255');
    process.exit(0);
  }
  console.error('Failed to connect to bus: No such file or directory');
  process.exit(1);
}
if (args[0] === 'inspect') {
  console.log(args.includes('{{.State.Running}}') ? String(process.env.BOOT_MODE !== 'exit') : '{"Running":false}');
}
if (args[0] === 'exec' && args.includes('info') && process.env.BOOT_MODE === 'docker-fail') {
  console.error('Cannot connect to the isolated Docker daemon');
  process.exit(1);
}
if (args[0] === 'logs') console.log('fixture systemd boot diagnostics');
`, { mode: 0o755 });
  // Keep timeout coverage fast while the real script still polls exactly 60 times.
  await fs.writeFile(path.join(bin, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const result = await execute('bash', [rehearsal, 'fixture-release'], {
    cwd: directory,
    env: { ...process.env, PATH: bin + ':' + process.env.PATH,
      SWU_REHEARSAL_LOG_DIR: logs, BOOT_CALLS: calls, BOOT_STATE: state, BOOT_MODE: mode },
  }).then(value => ({ ...value, code: 0 }), error => error);
  return { result, logs, attempts: Number(await fs.readFile(state, 'utf8')),
    calls: (await fs.readFile(calls, 'utf8')).trim().split('\n').map(line => JSON.parse(line)) };
}

test('Linux rehearsal waits for a delayed systemd bus before starting Docker or deployment', async t => {
  const value = await fixture(t, 'slow');
  assert.equal(value.result.code, 0);
  assert.equal(value.attempts, 4);
  const ready = value.calls.findLastIndex(args => args.includes('systemctl') && args.includes('show'));
  const start = value.calls.findIndex(args => args[0] === 'exec' && args.includes('bash'));
  const dockerReady = value.calls.findIndex(args => args[0] === 'exec' && args.includes('info'));
  const deployment = value.calls.findIndex(args => args.includes('SWU_ISOLATED_REHEARSAL=1'));
  assert(ready < start && start < dockerReady && dockerReady < deployment);
  assert(value.calls.some(args => args[0] === 'rm'));
});

test('Linux rehearsal reports an exited host and never runs deployment', async t => {
  const value = await fixture(t, 'exit');
  assert.equal(value.result.code, 1);
  assert.equal(value.attempts, 1);
  assert.match(value.result.stderr, /host exited before systemd/);
  assert.match(value.result.stderr, /fixture systemd boot diagnostics/);
  assert(!value.calls.some(args => args.includes('SWU_ISOLATED_REHEARSAL=1') || args.includes('bash')));
  assert.match(await fs.readFile(path.join(value.logs, 'host-boot.log'), 'utf8'), /boot diagnostics/);
  assert(value.calls.some(args => args[0] === 'rm'));
});

test('Linux rehearsal times out when the systemd bus never appears and never runs deployment', async t => {
  const value = await fixture(t, 'timeout');
  assert.equal(value.result.code, 1);
  assert.equal(value.attempts, 60);
  assert.match(value.result.stderr, /did not become ready within 60 seconds/);
  assert(!value.calls.some(args => args.includes('SWU_ISOLATED_REHEARSAL=1') || args.includes('bash')));
  assert(value.calls.some(args => args[0] === 'rm'));
});

test('Linux rehearsal refuses deployment when its isolated Docker daemon is unavailable', async t => {
  const value = await fixture(t, 'docker-fail');
  assert.equal(value.result.code, 1);
  assert.match(value.result.stderr, /Cannot connect to the isolated Docker daemon/);
  assert(!value.calls.some(args => args.includes('SWU_ISOLATED_REHEARSAL=1')));
  assert(value.calls.some(args => args[0] === 'rm'));
});
