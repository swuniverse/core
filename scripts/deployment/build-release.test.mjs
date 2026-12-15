import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildRelease, parseArguments, runtimeDependencyClosure } from './build-release.mjs';
import { verifyRelease } from './release-files.mjs';

async function temporaryDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-release-builder-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

function git(directory, ...args) {
  return execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function writeFile(root, relativePath, content, mode = 0o644) {
  const target = path.join(root, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, { mode });
  await fs.chmod(target, mode);
  return target;
}

async function initRepository(directory, entries) {
  await fs.mkdir(directory, { recursive: true });
  git(directory, 'init', '--quiet');
  git(directory, 'config', 'user.email', 'release-builder@example.invalid');
  git(directory, 'config', 'user.name', 'Release Builder Test');
  for (const [relativePath, content] of Object.entries(entries)) await writeFile(directory, relativePath, content);
  git(directory, 'add', '--all');
  git(directory, 'commit', '--quiet', '-m', 'test fixture');
  return git(directory, 'rev-parse', 'HEAD');
}

async function fakeWorkspace(parent) {
  const root = path.join(parent, 'workspace');
  await fs.mkdir(root, { recursive: true });
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.email', 'release-builder@example.invalid');
  git(root, 'config', 'user.name', 'Release Builder Test');
  await writeFile(root, 'apps/backend/dist/main.js', 'module.exports = "webpack backend";\n');
  await writeFile(root, 'scripts/deployment/tsconfig.runtime.json', '{}\n');
  await writeFile(root, 'apps/frontend/dist/index.html', '<main>built frontend</main>\n');
  await writeFile(root, 'apps/frontend/dist/assets/index-built.js', '/* built JS */\n');
  await writeFile(root, 'apps/frontend/dist/assets/planets/one.png', 'large external planet asset');
  await writeFile(root, 'deploy-remote.sh', '#!/bin/sh\nexit 0\n', 0o755);
  await writeFile(root, 'docker-compose.prod.yml', 'services: {}\n');
  await writeFile(root, 'docker-compose.migrate.prod.yml', 'services: {}\n');
  await writeFile(root, 'scripts/deployment/receive.mjs', 'export const receive = true;\n');
  await writeFile(root, 'scripts/deployment/host-config.cjs', 'module.exports = {};\n');
  await writeFile(root, 'scripts/deployment/install.sh', '#!/bin/sh\nexit 0\n', 0o755);
  await writeFile(root, 'game-data/historical.yaml', 'historical: true\n');
  await writeFile(root, 'assets/planets/one.png', 'large external planet asset');
  await writeFile(root, 'package-lock.json', JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { 'runtime-root': '1.0.0', typeorm: '0.3.0', react: '19.0.0' } },
      'node_modules/runtime-root': {
        version: '1.0.0',
        dependencies: { 'runtime-leaf': '1.0.0' },
        optionalDependencies: { 'missing-optional': '1.0.0' },
        peerDependencies: { 'peer-dependency': '1.0.0', 'optional-peer': '1.0.0' },
        peerDependenciesMeta: { 'optional-peer': { optional: true } },
      },
      'node_modules/runtime-leaf': { version: '1.0.0' },
      'node_modules/peer-dependency': { version: '1.0.0' },
      'node_modules/typeorm': { version: '0.3.0' },
      'node_modules/dotenv': { version: '16.4.7' },
      'node_modules/react': { version: '19.0.0' },
      'node_modules/dev-only-tool': { version: '1.0.0' },
    },
  }, null, 2) + '\n');
  await writeFile(root, 'node_modules/typescript/bin/tsc', `
const fs = require('node:fs');
const path = require('node:path');
const output = process.argv[process.argv.indexOf('--outDir') + 1];
function write(relative, content) { const target = path.join(output, relative); fs.mkdirSync(path.dirname(target), {recursive:true}); fs.writeFileSync(target, content); }
write('apps/backend/src/database/migration-manifest.js', "require('node:fs').writeFileSync(process.env.MIGRATION_MANIFEST_OUTPUT, JSON.stringify(['MigrationOne','MigrationTwo']) + '\\\\n');\\n");
write('apps/backend/src/database/deployment-cli.js', 'module.exports = true;\\n');
write('apps/backend/src/database/typeorm-migration.config.js', 'module.exports = true;\\n');
write('packages/shared/src/index.js', 'module.exports = { compiled: true };\\n');
`, 0o644);
  const packageVersions = {
    'runtime-root': '1.0.0',
    'runtime-leaf': '1.0.0',
    'peer-dependency': '1.0.0',
    typeorm: '0.3.0',
    dotenv: '16.4.7',
    react: '19.0.0',
    'dev-only-tool': '1.0.0',
  };
  for (const [packageName, version] of Object.entries(packageVersions)) {
    const packageDirectory = path.join(root, 'node_modules', packageName);
    await fs.mkdir(packageDirectory, { recursive: true });
    await writeFile(root, `node_modules/${packageName}/package.json`, JSON.stringify({ name: packageName, version, main: 'index.js' }));
    await writeFile(root, `node_modules/${packageName}/index.js`, 'module.exports = true;\n');
  }
  await writeFile(root, 'node_modules/typeorm/cli.js', 'module.exports = true;\n');
  const gameDataId = await initRepository(path.join(root, 'game-data'), { 'historical.yaml': 'historical: true\n' });
  const assetsId = await initRepository(path.join(root, 'assets'), { 'planets/one.png': 'large external planet asset' });
  git(root, 'add', 'apps', 'package-lock.json', 'scripts',
    'deploy-remote.sh', 'docker-compose.prod.yml', 'docker-compose.migrate.prod.yml');
  git(root, 'add', '-f', 'node_modules');
  git(root, 'commit', '--quiet', '-m', 'fixture release');
  return { root, releaseId: git(root, 'rev-parse', 'HEAD'), gameDataId, assetsId };
}

test('builder CLI requires output and node binary and accepts the test build switch', () => {
  assert.throws(() => parseArguments([]), /--output/);
  assert.deepEqual(parseArguments(['--output', '/tmp/release', '--node-bin', '/usr/bin/node', '--skip-build']), {
    output: '/tmp/release', nodeBin: '/usr/bin/node', skipBuild: true,
  });
  assert.throws(() => parseArguments(['--output', '/tmp/release', '--node-bin']), /Wert fehlt/);
});

test('runtime dependency closure follows dependencies, optional dependencies, and required peers while excluding tools', async t => {
  const parent = await temporaryDirectory(t);
  const fixture = await fakeWorkspace(parent);
  const closure = await runtimeDependencyClosure(fixture.root);

  assert.deepEqual(closure, [
    'node_modules/dotenv',
    'node_modules/peer-dependency',
    'node_modules/runtime-leaf',
    'node_modules/runtime-root',
    'node_modules/typeorm',
  ]);
  assert(!closure.includes('node_modules/react'));
  assert(!closure.includes('node_modules/dev-only-tool'));
});

test('missing or stale nested locked dependencies cannot fall back to another hoisted version', async t => {
  const parent = await temporaryDirectory(t);
  const fixture = await fakeWorkspace(parent);
  const file = path.join(fixture.root, 'package-lock.json');
  const lock = JSON.parse(await fs.readFile(file, 'utf8'));
  lock.packages['node_modules/runtime-root'].dependencies['runtime-leaf'] = '2.0.0';
  lock.packages['node_modules/runtime-root/node_modules/runtime-leaf'] = { version: '2.0.0' };
  await fs.writeFile(file, JSON.stringify(lock));
  await assert.rejects(runtimeDependencyClosure(fixture.root), /Installiertes Runtime-Paket fehlt/);
  await writeFile(fixture.root, 'node_modules/runtime-root/node_modules/runtime-leaf/package.json', JSON.stringify({ name: 'runtime-leaf', version: '1.9.0' }));
  await assert.rejects(runtimeDependencyClosure(fixture.root), /Lockfile/);
});

test('workspace output is limited to a direct output child', async t => {
  const parent = await temporaryDirectory(t);
  const fixture = await fakeWorkspace(parent);
  await assert.rejects(buildRelease({
    output: path.join(fixture.root, 'apps', 'backend', 'dist', 'release'),
    nodeBin: process.execPath,
    skipBuild: true,
    root: fixture.root,
  }), /output\/<name>/);
});

test('skip-build creates a complete payload, keeps assets external, and resolves compiled shared at runtime', async t => {
  const parent = await temporaryDirectory(t);
  const fixture = await fakeWorkspace(parent);
  const output = path.join(fixture.root, 'output', 'release');
  const manifest = await buildRelease({ output, nodeBin: process.execPath, skipBuild: true, root: fixture.root });

  assert.equal(manifest.formatVersion, 2);
  assert.equal(manifest.runtime, 'host');
  assert.equal(manifest.releaseId, fixture.releaseId);
  assert.equal(manifest.gameDataId, fixture.gameDataId);
  assert.equal(manifest.assetsId, fixture.assetsId);
  assert.equal(manifest.platform, 'linux');
  assert.equal(manifest.arch, 'x64');
  assert.equal(manifest.nodeVersion, process.version);
  assert.equal(manifest.runtimePackages['node_modules/dotenv'], '16.4.7');
  assert.equal(manifest.runtimePackages['node_modules/@swuniverse/shared'], '0.0.0-release');
  assert(manifest.files['dist/main.js']);
  assert(manifest.files['dist/required-migrations.json']);
  assert(manifest.files['node_modules/runtime-root/index.js']);
  assert(manifest.files['node_modules/dotenv/index.js']);
  assert(manifest.files['node_modules/typeorm/cli.js']);
  assert(!manifest.files['node_modules/react/index.js']);
  assert(!manifest.files['node_modules/dev-only-tool/index.js']);
  assert(!manifest.files['frontend/assets/planets/one.png']);
  assert(manifest.files['frontend/assets/index-built.js']);
  assert.match(manifest.assetsFiles['planets/one.png'], /^[a-f0-9]{64}$/);
  assert.equal(await fs.readFile(path.join(output, 'frontend', 'release-id'), 'utf8'), fixture.releaseId);
  assert.equal(await fs.readFile(path.join(output, 'game-data', 'historical.yaml'), 'utf8'), 'historical: true\n');
  assert((await fs.readFile(path.join(output, 'runtime', 'apps', 'backend', 'src', 'database', 'migration-manifest.js'), 'utf8'))
    .includes('MIGRATION_MANIFEST_OUTPUT'));
  assert.equal(JSON.parse(await fs.readFile(path.join(output, 'package.json'), 'utf8')).type, 'commonjs');

  const nodeMode = (await fs.stat(path.join(output, 'node', 'bin', 'node'))).mode;
  assert(nodeMode & 0o111, 'packaged Node retains executable mode');
  const runtimeRequire = createRequire(path.join(output, 'runtime', 'apps', 'backend', 'src', 'entry.js'));
  assert.deepEqual(runtimeRequire('@swuniverse/shared'), { compiled: true });
  const verified = await verifyRelease(output, fixture.releaseId);
  assert.deepEqual(verified, manifest);
});
