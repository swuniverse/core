import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { maintenanceCaddy, onlineCaddy } from './host-config.mjs';
const execute = promisify(execFile);
const [release, previous, stale] = ['a', 'b', 'd'].map(value => value.repeat(40));

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'swu-dev-')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const id of [release, previous, stale]) await fs.mkdir(path.join(root, 'releases', id, 'scripts/deployment'), { recursive: true });
  const directory = path.join(root, 'releases', release);
  await fs.copyFile(new URL('./dev-server.sh', import.meta.url), path.join(directory, 'scripts/deployment/dev-server.sh'));
  await fs.mkdir(path.join(directory, 'node/bin'), { recursive: true });
  await fs.symlink(process.execPath, path.join(directory, 'node/bin/node'));
  await fs.mkdir(path.join(directory, 'node_modules/bcrypt'), { recursive: true });
  await fs.writeFile(path.join(directory, 'node_modules/bcrypt/index.js'), 'exports.hashSync=()=>"$2b$12$fixture";');
  await fs.writeFile(path.join(directory, 'release.json'), JSON.stringify({ assetsId: 'c'.repeat(40) }));
  await fs.symlink(path.join(root, 'releases', previous), path.join(root, 'current'));
  await fs.mkdir(path.join(root, 'bin'));
  await fs.writeFile(path.join(root, 'bin/docker'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS"\ncase "$*" in *"$FAIL_ON"*) exit 1;; esac\n', { mode: 0o755 });
  await fs.writeFile(path.join(root, 'bin/chown'), '#!/bin/sh\n', { mode: 0o755 });
  const run = (action, failOn = 'never') => execute('bash', [path.join(directory, 'scripts/deployment/dev-server.sh'), action], {
    env: { ...process.env, DEPLOYMENT_ROOT: root, SWU_DEPLOY_LOCK_HELD: '1', CALLS: path.join(root, 'calls'), FAIL_ON: failOn,
      PATH: path.join(root, 'bin') + ':' + process.env.PATH } });
  return { root, directory, run, calls: () => fs.readFile(path.join(root, 'calls'), 'utf8') };
}

test('dev deploy keeps its secrets private and stable, migrates before start and prunes old releases', async t => {
  const { root, directory, run, calls } = await fixture(t);
  const { stdout, stderr } = await run('deploy');
  const secrets = await fs.readFile(path.join(root, 'config/secrets.env'), 'utf8');
  for (const line of secrets.trim().split('\n')) assert(!(stdout + stderr).includes(line.split('=')[1]));
  assert.equal((await fs.stat(path.join(root, 'config/secrets.env'))).mode & 0o777, 0o600);
  const environment = await fs.readFile(path.join(root, 'config/backend.env'), 'utf8');
  assert.match(environment, /NODE_ENV=development/);
  assert(!environment.includes('SMTP'));
  assert((await fs.readFile(path.join(root, 'config/basic-auth.caddy'), 'utf8')).includes('$2b$12$fixture'));
  const log = await calls();
  assert(log.indexOf('migration:run') < log.indexOf('--remove-orphans'));
  assert(!log.includes('swuniverse-prod'));
  assert.equal(await fs.readlink(path.join(root, 'current')), directory);
  assert.deepEqual((await fs.readdir(path.join(root, 'releases'))).sort(), [release, previous]);
  await run('deploy');
  assert.equal(await fs.readFile(path.join(root, 'config/secrets.env'), 'utf8'), secrets);
});

test('failed dev migration leaves the backend stopped and the active release unchanged', async t => {
  const { root, run, calls } = await fixture(t);
  await assert.rejects(run('deploy', 'migration:run'), /Dev-Migration fehlgeschlagen/);
  assert(!(await calls()).includes('--remove-orphans'));
  assert.equal(await fs.readlink(path.join(root, 'current')), path.join(root, 'releases', previous));
});

test('dev is only reachable through its own container and stays online during PROD maintenance', () => {
  const online = onlineCaddy({ releaseId: release, assetsId: 'c'.repeat(40) });
  for (const config of [online, maintenanceCaddy(release)]) assert.match(config, /dev\.swuniverse\.net \{\n reverse_proxy swu-dev-web:80\n\}/);
});
