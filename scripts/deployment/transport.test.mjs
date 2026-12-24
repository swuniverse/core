import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execute = promisify(execFile);
const upload = new URL('./upload-release.sh', import.meta.url).pathname;

for (const [action, root] of [['prepare', '/opt/swuniverse'], ['dev', '/opt/swuniverse-dev']]) test('first upload (' + action + ') works when the server has no asset directory and never contacts a real SSH host', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-upload-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  for (const name of ['bin', 'output/release', 'scripts/deployment', 'assets']) await fs.mkdir(path.join(directory, name), { recursive: true });
  await fs.writeFile(path.join(directory, 'output/release/release.json'), JSON.stringify({ assetsId: 'c'.repeat(40), assetsFiles: { 'planet.gif': 'd'.repeat(64) } }));
  await fs.writeFile(path.join(directory, 'output/release.tar.gz'), 'release-fixture');
  await fs.writeFile(path.join(directory, 'scripts/deployment/receive-release.sh'), 'fixture');
  const fakeSsh = `#!${process.execPath}
const fs=require('fs'), cp=require('child_process'), command=process.argv.at(-1);
fs.appendFileSync(process.env.UPLOAD_CALLS,command+'\\n');
if(command.includes('-mindepth 1')) {
  const local=command.replaceAll('$(id -u)','0').replaceAll('/opt/swuniverse',process.env.MISSING_HOST);
  const result=cp.spawnSync('bash',['-c',local],{encoding:'utf8'});
  process.stdout.write(result.stdout);process.stderr.write(result.stderr);process.exit(result.status);
}
if(command.includes('test -d'))process.exit(1);
process.exit(0);
`;
  await fs.writeFile(path.join(directory, 'bin/ssh'), fakeSsh, { mode: 0o755 });
  await fs.writeFile(path.join(directory, 'bin/rsync'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$UPLOAD_CALLS"\n', { mode: 0o755 });
  const calls = path.join(directory, 'calls');
  await execute('bash', [upload], { cwd: directory, env: { ...process.env, PATH: path.join(directory, 'bin') + ':' + process.env.PATH,
    RELEASE_ID: 'a'.repeat(40), GITHUB_RUN_ID: '123', DEPLOYMENT_ACTION: action, SSH_HOST: 'never-contact.invalid', SSH_USERNAME: 'root',
    SSH_KEY: 'test-key', SSH_KNOWN_HOSTS: 'test-known-host', UPLOAD_CALLS: calls, MISSING_HOST: path.join(directory, 'absent-host') } });
  const text = await fs.readFile(calls, 'utf8');
  assert(text.includes('--files-from=')); assert(text.includes('receive-release.sh')); assert(text.includes("'" + action + "'"));
  assert(text.includes("test -d '" + root + "/static-assets/"));
  assert.equal(text.includes('/opt/swuniverse-dev'), action === 'dev');
});
