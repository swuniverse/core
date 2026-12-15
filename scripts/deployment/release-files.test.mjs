import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checksum, verifyAssets, verifyRelease, verifyTree } from './release-files.mjs';

const releaseId = 'a'.repeat(40);
const gameDataId = 'b'.repeat(40);
const assetsId = 'c'.repeat(40);
const requiredPaths = [
  'node/bin/node',
  'dist/main.js',
  'dist/required-migrations.json',
  'frontend/index.html',
  'frontend/release-id',
  'node_modules/@swuniverse/shared/index.js',
  'node_modules/typeorm/cli.js',
  'runtime/apps/backend/src/database/deployment-cli.js',
  'runtime/apps/backend/src/database/typeorm-migration.config.js',
  'runtime/apps/backend/src/database/migration-manifest.js',
];

async function temporaryDirectory(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-release-files-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

async function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content);
  return target;
}

async function manifestFor(root, files = requiredPaths) {
  const checksums = {};
  for (const relativePath of files) {
    const target = path.join(root, ...relativePath.split('/'));
    try { await fs.access(target); }
    catch { await writeFile(root, relativePath, relativePath === 'dist/required-migrations.json' ? '["MigrationOne"]\n' : relativePath === 'frontend/release-id' ? releaseId : relativePath); }
    checksums[relativePath] = await checksum(target);
  }
  return {
    formatVersion: 2,
    runtime: 'host',
    releaseId,
    gameDataId,
    assetsId,
    nodeVersion: 'v24.22.1',
    platform: 'linux',
    arch: 'x64',
    files: checksums,
    assetsFiles: { 'placeholder.png': '0'.repeat(64) },
  };
}

test('even a checksum-consistent frontend must identify the same release', async t => {
  const root = await temporaryDirectory(t);
  await writeFile(root, 'frontend/release-id', 'f'.repeat(40));
  const manifest = await manifestFor(root);
  await writeFile(root, 'release.json', JSON.stringify(manifest));
  await assert.rejects(verifyRelease(root, releaseId), /Frontend gehört nicht/);
});

test('checksums stream file contents and release verification accepts the matching release', async t => {
  const root = await temporaryDirectory(t);
  await writeFile(root, 'dist/main.js', 'release entry');
  const manifest = await manifestFor(root);
  await writeFile(root, 'release.json', JSON.stringify(manifest));

  assert.equal(await checksum(path.join(root, 'dist/main.js')), manifest.files['dist/main.js']);
  assert.deepEqual(await verifyRelease(root, releaseId), manifest);
});

test('release verification rejects another release, a missing file, a changed file, and an extra file', async t => {
  const root = await temporaryDirectory(t);
  await writeFile(root, 'dist/main.js', 'release entry');
  const manifest = await manifestFor(root);
  await writeFile(root, 'release.json', JSON.stringify(manifest));

  await assert.rejects(verifyRelease(root, 'd'.repeat(40)), /Release-ID/);
  await fs.writeFile(path.join(root, 'dist/main.js'), 'tampered');
  await assert.rejects(verifyRelease(root, releaseId), /Prüfsumme/);
  await fs.writeFile(path.join(root, 'dist/main.js'), 'release entry');
  await fs.rm(path.join(root, 'dist/main.js'));
  await assert.rejects(verifyRelease(root), /fehlt/);
  await writeFile(root, 'dist/main.js', 'release entry');
  await writeFile(root, 'unexpected.txt', 'extra');
  await assert.rejects(verifyRelease(root), /Zusätzliche Datei/);
});

test('file verification rejects traversal and symlinks escaping the verified root', async t => {
  const root = await temporaryDirectory(t);
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'swu-release-outside-'));
  t.after(() => fs.rm(outside, { recursive: true, force: true }));
  await writeFile(root, 'inside.txt', 'inside');
  await writeFile(outside, 'secret.txt', 'outside');

  await assert.rejects(verifyTree(root, { '../secret.txt': '0'.repeat(64) }), /relativen Pfad|relativer Pfad/);
  await fs.symlink(path.join(outside, 'secret.txt'), path.join(root, 'leak.txt'));
  await assert.rejects(verifyTree(root, { 'inside.txt': await checksum(path.join(root, 'inside.txt')) }), /Symlink verlässt/);
});

test('release verification rejects manifests with an incompatible platform or schema', async t => {
  const root = await temporaryDirectory(t);
  await writeFile(root, 'dist/main.js', 'release entry');
  const manifest = await manifestFor(root);
  manifest.arch = 'arm64';
  await writeFile(root, 'release.json', JSON.stringify(manifest));

  await assert.rejects(verifyRelease(root), /Manifest/);
});

test('asset verification checks the exact asset tree and ignores only git metadata', async t => {
  const root = await temporaryDirectory(t);
  const assetDirectory = path.join(root, 'assets');
  await writeFile(assetDirectory, 'planets/one.png', 'planet');
  await writeFile(assetDirectory, '.git', 'gitdir: ../.git/modules/assets');
  const assetsFiles = { 'planets/one.png': await checksum(path.join(assetDirectory, 'planets/one.png')) };
  const manifest = { ...await manifestFor(root), assetsFiles };

  assert.equal(await verifyAssets(assetDirectory, manifest), true);
  await writeFile(assetDirectory, 'untracked.txt', 'unexpected');
  await assert.rejects(verifyAssets(assetDirectory, manifest), /Zusätzliche Datei/);
  await fs.rm(path.join(assetDirectory, 'untracked.txt'));
  await fs.writeFile(path.join(assetDirectory, 'planets', 'one.png'), 'changed');
  await assert.rejects(verifyAssets(assetDirectory, manifest), /Prüfsumme/);
});

test('an in-root file symlink is accepted only when its contents match', async t => {
  const root = await temporaryDirectory(t);
  await writeFile(root, 'real.txt', 'same bytes');
  await fs.symlink('real.txt', path.join(root, 'alias.txt'));

  assert.equal(await verifyTree(root, {
    'real.txt': await checksum(path.join(root, 'real.txt')),
    'alias.txt': await checksum(path.join(root, 'real.txt')),
  }), true);
});
