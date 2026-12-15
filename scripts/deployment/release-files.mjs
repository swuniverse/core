import { createReadStream } from 'node:fs';
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const sha256Pattern = /^[a-f0-9]{64}$/;
const releaseIdPattern = /^[a-f0-9]{40}$/;
const requiredReleaseFiles = [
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

export async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function safeRelativePath(relativePath) {
  if (typeof relativePath !== 'string' || relativePath.length === 0 ||
      relativePath.includes('\\') || relativePath.includes('\0') ||
      path.posix.isAbsolute(relativePath) || /^[A-Za-z]:/.test(relativePath)) {
    throw new Error(`Ungültiger relativer Pfad: ${String(relativePath)}`);
  }
  const parts = relativePath.split('/');
  if (parts.some(part => part === '' || part === '.' || part === '..') ||
      path.posix.normalize(relativePath) !== relativePath) {
    throw new Error(`Ungültiger relativer Pfad: ${relativePath}`);
  }
  return parts;
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function ignoredPath(relativePath, ignoredPaths) {
  return ignoredPaths.some(ignored => relativePath === ignored || relativePath.startsWith(`${ignored}/`));
}

async function collectTreeFiles(root, ignoredPaths) {
  const rootReal = await fs.realpath(root);
  const files = new Set();

  async function visit(directory, prefix = '') {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      safeRelativePath(relativePath);
      if (ignoredPath(relativePath, ignoredPaths)) continue;

      const absolutePath = path.join(directory, entry.name);
      const details = await fs.lstat(absolutePath);
      if (details.isSymbolicLink()) {
        const target = await fs.realpath(absolutePath);
        if (!inside(rootReal, target)) throw new Error(`Symlink verlässt das Prüfverzeichnis: ${relativePath}`);
        const targetStat = await fs.stat(absolutePath);
        if (!targetStat.isFile()) throw new Error(`Kein reguläres Releasefile: ${relativePath}`);
        files.add(relativePath);
      } else if (details.isDirectory()) {
        await visit(absolutePath, relativePath);
      } else if (details.isFile()) {
        files.add(relativePath);
      } else {
        throw new Error(`Nicht unterstützter Dateityp im Prüfverzeichnis: ${relativePath}`);
      }
    }
  }

  await visit(rootReal);
  return { rootReal, files };
}

function checksumMap(files, fieldName) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    throw new Error(`${fieldName} muss ein Pfad-Prüfsummen-Objekt sein`);
  }
  const entries = Object.entries(files);
  for (const [relativePath, digest] of entries) {
    safeRelativePath(relativePath);
    if (typeof digest !== 'string' || !sha256Pattern.test(digest)) {
      throw new Error(`Ungültige SHA-256-Prüfsumme für ${relativePath}`);
    }
  }
  return entries;
}

export async function verifyTree(directory, files, options = {}) {
  const expectedEntries = checksumMap(files, 'files');
  const allowedPaths = new Set((options.allowFiles ?? []).map(value => safeRelativePath(value).join('/')));
  const ignoredPaths = (options.ignorePaths ?? []).map(value => safeRelativePath(value).join('/'));
  const { rootReal, files: actualFiles } = await collectTreeFiles(directory, ignoredPaths);
  const expected = new Set(expectedEntries.map(([relativePath]) => relativePath));

  for (const actualPath of actualFiles) {
    if (!expected.has(actualPath) && !allowedPaths.has(actualPath)) {
      throw new Error(`Zusätzliche Datei im geprüften Verzeichnis: ${actualPath}`);
    }
  }
  for (const [relativePath, digest] of expectedEntries) {
    if (!actualFiles.has(relativePath)) throw new Error(`Datei im geprüften Verzeichnis fehlt: ${relativePath}`);
    const absolutePath = path.resolve(rootReal, ...safeRelativePath(relativePath));
    if (!inside(rootReal, absolutePath)) throw new Error(`Pfad verlässt das Prüfverzeichnis: ${relativePath}`);
    const actualDigest = await checksum(absolutePath);
    if (actualDigest !== digest) throw new Error(`Prüfsumme stimmt nicht: ${relativePath}`);
  }
  return true;
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) ||
      manifest.formatVersion !== 2 || manifest.runtime !== 'host' ||
      manifest.platform !== 'linux' || manifest.arch !== 'x64' ||
      !releaseIdPattern.test(manifest.releaseId ?? '') ||
      !releaseIdPattern.test(manifest.gameDataId ?? '') ||
      !releaseIdPattern.test(manifest.assetsId ?? '') ||
      typeof manifest.nodeVersion !== 'string' || !/^v24\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(manifest.nodeVersion)) {
    throw new Error('Ungültiges Host-Release-Manifest');
  }
  const fileEntries = checksumMap(manifest.files, 'files');
  const filePaths = new Set(fileEntries.map(([relativePath]) => relativePath));
  for (const requiredPath of requiredReleaseFiles) {
    if (!filePaths.has(requiredPath)) throw new Error(`Release-Manifest ohne erforderliche Datei: ${requiredPath}`);
  }
  if (manifest.runtimePackages !== undefined) {
    if (!manifest.runtimePackages || typeof manifest.runtimePackages !== 'object' || Array.isArray(manifest.runtimePackages) ||
        Object.keys(manifest.runtimePackages).length === 0) {
      throw new Error('Ungültige Runtime-Paketversionen im Release-Manifest');
    }
    for (const [packagePath, version] of Object.entries(manifest.runtimePackages)) {
      safeRelativePath(packagePath);
      if (!packagePath.startsWith('node_modules/') || typeof version !== 'string' || version.length === 0 ||
          !filePaths.has(`${packagePath}/package.json`)) {
        throw new Error(`Ungültige Runtime-Paketversion: ${packagePath}`);
      }
    }
  }
  const assetsEntries = checksumMap(manifest.assetsFiles, 'assetsFiles');
  if (assetsEntries.length === 0) throw new Error('Release-Manifest enthält keine Assets');
}

export async function verifyRelease(directory, expectedRelease, options = {}) {
  const root = await fs.realpath(directory);
  const manifestPath = path.join(root, 'release.json');
  let manifest;
  try {
    const details = await fs.lstat(manifestPath);
    if (details.isSymbolicLink() && !inside(root, await fs.realpath(manifestPath))) {
      throw new Error('Release-Manifest-Symlink verlässt das Release');
    }
    if (!details.isFile() && !details.isSymbolicLink()) throw new Error('Release-Manifest ist keine Datei');
    manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  } catch {
    throw new Error('Release-Manifest fehlt oder ist ungültig');
  }
  validateManifest(manifest);
  const expectedId = typeof expectedRelease === 'string' ? expectedRelease : expectedRelease?.releaseId;
  if (expectedRelease !== undefined && expectedId !== manifest.releaseId) {
    throw new Error('Release-ID stimmt nicht mit der erwarteten Revision überein');
  }
  await verifyTree(root, manifest.files, { allowFiles: ['release.json', ...(options.allowFiles ?? [])] });
  if ((await fs.readFile(path.join(root, 'frontend', 'release-id'), 'utf8')).trim() !== manifest.releaseId) {
    throw new Error('Frontend gehört nicht zum Release');
  }
  let migrations;
  try {
    migrations = JSON.parse(await fs.readFile(path.join(root, 'dist', 'required-migrations.json'), 'utf8'));
  } catch {
    throw new Error('Erforderliches Migrationsmanifest fehlt oder ist ungültig');
  }
  if (!Array.isArray(migrations) || migrations.length === 0 ||
      migrations.some(name => typeof name !== 'string' || name.length === 0) ||
      new Set(migrations).size !== migrations.length) {
    throw new Error('Erforderliches Migrationsmanifest ist ungültig');
  }

  if (options.verifyNode) {
    const nodePath = path.join(root, 'node', 'bin', 'node');
    let output;
    try {
      ({ stdout: output } = await execFileAsync(nodePath, ['--version'], { timeout: 10_000 }));
    } catch {
      throw new Error('Release-Node konnte nicht ausgeführt werden');
    }
    if (output.trim() !== manifest.nodeVersion) throw new Error('Release-Node-Version stimmt nicht mit dem Manifest überein');
  }
  return manifest;
}

export async function verifyAssets(assetDirectory, manifest) {
  validateManifest(manifest);
  return verifyTree(assetDirectory, manifest.assetsFiles, { ignorePaths: ['.git'] });
}
