import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksum } from './release-files.mjs';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(scriptDirectory, '../..');
const releaseIdPattern = /^[a-f0-9]{40}$/;
const excludedRootDependencies = new Set([
  '@xyflow/react', 'elkjs', 'react', 'react-dom', 'react-router-dom', 'socket.io-client', 'zustand',
]);

function safeRelativePath(relativePath) {
  if (!relativePath || path.posix.isAbsolute(relativePath) || relativePath.includes('\\') || relativePath.includes('\0')) {
    throw new Error(`Ungültiger relativer Pfad: ${String(relativePath)}`);
  }
  const parts = relativePath.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error(`Ungültiger relativer Pfad: ${relativePath}`);
  return parts;
}

function command(commandName, args, options = {}) {
  return execFileSync(commandName, args, {
    cwd: options.cwd ?? workspaceRoot,
    env: { ...process.env, ...options.env },
    encoding: options.encoding ?? 'utf8',
    stdio: options.stdio ?? ['ignore', 'pipe', 'pipe'],
  });
}

function gitOutput(cwd, ...args) {
  return command('git', args, { cwd }).trim();
}

function gitFiles(cwd) {
  return command('git', ['ls-tree', '-r', '--name-only', '-z', 'HEAD'], { cwd, encoding: 'buffer' })
    .toString('utf8').split('\0').filter(Boolean);
}

function within(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function canonicalDestination(target) {
  let ancestor = path.dirname(target);
  const suffix = [path.basename(target)];
  while (true) {
    try {
      return path.join(await fs.realpath(ancestor), ...suffix);
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw error;
      suffix.unshift(path.basename(ancestor));
      ancestor = parent;
    }
  }
}

async function copyFile(source, destination) {
  const sourceReal = await fs.realpath(source);
  const stats = await fs.stat(sourceReal);
  if (!stats.isFile()) throw new Error(`Erwartete Datei: ${source}`);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.copyFile(sourceReal, destination);
  await fs.chmod(destination, stats.mode & 0o777);
}

async function copyTree(source, destination, { filter = () => true } = {}) {
  const sourceRoot = await fs.realpath(source);
  const activeDirectories = new Set();

  async function visit(currentSource, relativePath) {
    if (relativePath && !(await filter(relativePath, currentSource, false))) return;
    const actualSource = await fs.realpath(currentSource);
    if (!within(sourceRoot, actualSource)) throw new Error(`Kopierquelle verlässt den Quellbaum: ${relativePath}`);
    const stats = await fs.stat(actualSource);
    const destinationPath = relativePath ? path.join(destination, ...safeRelativePath(relativePath)) : destination;
    if (stats.isDirectory()) {
      if (activeDirectories.has(actualSource)) throw new Error(`Zyklischer Symlink im Quellbaum: ${relativePath}`);
      activeDirectories.add(actualSource);
      await fs.mkdir(destinationPath, { recursive: true, mode: stats.mode & 0o777 });
      const entries = await fs.readdir(actualSource);
      entries.sort((left, right) => left.localeCompare(right));
      for (const entry of entries) {
        const nextRelative = relativePath ? `${relativePath}/${entry}` : entry;
        await visit(path.join(actualSource, entry), nextRelative);
      }
      await fs.chmod(destinationPath, stats.mode & 0o777);
      activeDirectories.delete(actualSource);
      return;
    }
    if (!stats.isFile()) throw new Error(`Nicht unterstützter Dateityp: ${relativePath}`);
    if (relativePath && !(await filter(relativePath, actualSource, true))) return;
    await fs.mkdir(path.dirname(destinationPath), { recursive: true });
    await fs.copyFile(actualSource, destinationPath);
    await fs.chmod(destinationPath, stats.mode & 0o777);
  }

  await visit(sourceRoot, '');
}

function moduleLockPath(packageName) {
  return `node_modules/${packageName}`;
}

function lockedDependencyCandidates(packages, ownerKey, packageName) {
  let current = ownerKey || '.';
  const visited = new Set();
  const candidates = [];
  while (current && !visited.has(current)) {
    visited.add(current);
    const candidate = current === '.'
      ? moduleLockPath(packageName)
      : `${current}/node_modules/${packageName}`;
    if (Object.hasOwn(packages, candidate)) candidates.push(candidate);
    if (current === '.') break;

    const parent = path.posix.dirname(current);
    current = parent === '.'
      ? '.'
      : (parent === 'node_modules' || parent.endsWith('/node_modules')
          ? (path.posix.dirname(parent) || '.')
          : parent);
  }
  return candidates;
}

async function findInstalledDependency(root, packages, ownerKey, packageName) {
  // npm ci realizes the nearest locked entry. Never substitute a different hoisted version.
  for (const candidate of lockedDependencyCandidates(packages, ownerKey, packageName)) {
    const entry = packages[candidate];
    if (entry.link) continue;
    return candidate;
  }
  return undefined;
}

export async function runtimeDependencyClosure(root = workspaceRoot, lock = undefined) {
  const rootPath = path.resolve(root);
  const packageLock = lock ?? JSON.parse(await fs.readFile(path.join(rootPath, 'package-lock.json'), 'utf8'));
  const packages = packageLock.packages;
  const rootEntry = packages?.[''];
  if (!packages || !rootEntry) throw new Error('package-lock.json enthält keinen Root-Package-Eintrag');
  const rootDependencies = { ...(rootEntry.dependencies ?? {}) };
  delete rootDependencies['@xyflow/react'];
  for (const dependency of excludedRootDependencies) delete rootDependencies[dependency];
  rootDependencies.dotenv = packages[moduleLockPath('dotenv')]?.version;
  if (!rootDependencies.dotenv) throw new Error('dotenv fehlt im installierten Lockfile');

  const selected = new Set();
  const visited = new Set();
  const optionalAt = entry => new Set(Object.keys(entry.optionalDependencies ?? {}));

  async function visit(packageKey, requestedBy, optional = false) {
    const entry = packages[packageKey];
    if (!entry || entry.link) {
      if (optional) return;
      throw new Error(`Gesperrtes Runtime-Paket fehlt (${requestedBy}): ${packageKey}`);
    }
    const installedPath = path.join(rootPath, ...packageKey.split('/'));
    let details;
    try { details = await fs.stat(installedPath); }
    catch (error) {
      if (optional && error.code === 'ENOENT') return;
      throw new Error(`Installiertes Runtime-Paket fehlt (${requestedBy}): ${packageKey}`);
    }
    if (!details.isDirectory()) throw new Error(`Runtime-Paket ist kein Verzeichnis: ${packageKey}`);
    const installed = JSON.parse(await fs.readFile(path.join(installedPath, 'package.json'), 'utf8'));
    if (installed.version !== entry.version) throw new Error(`Runtime-Paket stimmt nicht mit dem Lockfile überein: ${packageKey}`);
    selected.add(packageKey);
    if (visited.has(packageKey)) return;
    visited.add(packageKey);

    const optionalNames = optionalAt(entry);
    const dependencyNames = new Set([
      ...Object.keys(entry.dependencies ?? {}),
      ...Object.keys(entry.optionalDependencies ?? {}),
    ]);
    for (const dependencyName of dependencyNames) {
      const resolved = await findInstalledDependency(rootPath, packages, packageKey, dependencyName);
      if (!resolved) {
        if (optionalNames.has(dependencyName)) continue;
        throw new Error(`Runtime-Abhängigkeit ${dependencyName} fehlt für ${packageKey}`);
      }
      await visit(resolved, packageKey, optionalNames.has(dependencyName));
    }
    for (const [peerName, metadata] of Object.entries(entry.peerDependenciesMeta ?? {})) {
      if (metadata?.optional === true) optionalNames.add(peerName);
    }
    for (const peerName of Object.keys(entry.peerDependencies ?? {})) {
      if (optionalNames.has(peerName)) continue;
      const resolved = await findInstalledDependency(rootPath, packages, packageKey, peerName);
      if (!resolved) throw new Error(`Erforderliches Peer-Paket ${peerName} fehlt für ${packageKey}`);
      await visit(resolved, packageKey, false);
    }
  }

  for (const dependencyName of Object.keys(rootDependencies).sort()) {
    const resolved = await findInstalledDependency(rootPath, packages, '', dependencyName);
    if (!resolved) throw new Error(`Runtime-Abhängigkeit fehlt im Lockfile: ${dependencyName}`);
    await visit(resolved, 'root');
  }
  return [...selected].sort();
}

async function copyRuntimeDependencies(root, releaseDirectory) {
  const packageLock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
  const closure = await runtimeDependencyClosure(root, packageLock);
  const runtimePackages = {};
  for (const packageKey of closure) {
    const source = path.join(root, ...packageKey.split('/'));
    const destination = path.join(releaseDirectory, ...packageKey.split('/'));
    const installed = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'));
    const locked = packageLock.packages[packageKey];
    if (typeof installed.version !== 'string' || installed.version !== locked.version) {
      throw new Error(`Installierte Runtime-Version stimmt nicht mit package-lock.json überein: ${packageKey}`);
    }
    runtimePackages[packageKey] = installed.version;
    await copyTree(source, destination, {
      filter: async relativePath => !relativePath.split('/').includes('node_modules'),
    });
  }
  return runtimePackages;
}

async function copyTrackedFiles(submoduleDirectory, destination) {
  await fs.mkdir(destination, { recursive: true });
  const archive = path.join(path.dirname(destination), `.game-data-${process.pid}-${Date.now()}.tar`);
  try {
    command('git', ['-C', submoduleDirectory, 'archive', '--format=tar', '--output', archive, 'HEAD']);
    command('tar', ['-xf', archive, '-C', destination]);
  } finally {
    await fs.rm(archive, { force: true });
  }
}

async function assetFilesManifest(assetsDirectory) {
  try {
    command('git', ['-C', assetsDirectory, 'diff', '--quiet', 'HEAD', '--']);
  } catch {
    throw new Error('Getrackte Assets müssen dem Assets-Submodulstand entsprechen');
  }
  const assetsRoot = await fs.realpath(assetsDirectory);
  const result = {};
  for (const relativePath of gitFiles(assetsDirectory)) {
    const parts = safeRelativePath(relativePath);
    if (parts.includes('.git')) continue;
    const source = path.join(assetsRoot, ...parts);
    const sourceReal = await fs.realpath(source);
    if (!within(assetsRoot, sourceReal)) throw new Error(`Getracktes Asset verlässt das Submodul: ${relativePath}`);
    const stats = await fs.stat(sourceReal);
    if (!stats.isFile()) throw new Error(`Getracktes Asset ist keine Datei: ${relativePath}`);
    result[parts.join('/')] = await checksum(sourceReal);
  }
  return result;
}

async function copyDeploymentScripts(root, destination) {
  await copyFile(path.join(root, 'deploy-remote.sh'), path.join(destination, 'deploy-remote.sh'));
  await fs.mkdir(path.join(destination, 'scripts', 'deployment'), { recursive: true });
  const sourceDirectory = path.join(root, 'scripts', 'deployment');
  const entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(?:mjs|cjs|sh)$/.test(entry.name)) continue;
    await copyFile(path.join(sourceDirectory, entry.name), path.join(destination, 'scripts', 'deployment', entry.name));
  }
  for (const name of ['docker-compose.prod.yml', 'docker-compose.migrate.prod.yml']) {
    await copyFile(path.join(root, name), path.join(destination, name));
  }
}

async function compileRuntime(root, runtimeDirectory) {
  const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  await fs.access(compiler);
  command(process.execPath, [compiler, '-p', path.join(root, 'scripts', 'deployment', 'tsconfig.runtime.json'), '--outDir', runtimeDirectory], {
    cwd: root,
    stdio: 'inherit',
  });
}

export async function createSharedRuntimePackage(releaseDirectory) {
  const sharedPackage = path.join(releaseDirectory, 'node_modules', '@swuniverse', 'shared');
  await fs.mkdir(sharedPackage, { recursive: true });
  await fs.writeFile(path.join(sharedPackage, 'package.json'), JSON.stringify({
    name: '@swuniverse/shared', version: '0.0.0-release', type: 'commonjs', main: 'index.js',
  }, null, 2) + '\n');
  await fs.writeFile(path.join(sharedPackage, 'index.js'), "'use strict';\nmodule.exports = require('../../../runtime/packages/shared/src/index.js');\n");
  return '0.0.0-release';
}

async function migrationManifest(root, stageDirectory) {
  const runtimeDirectory = path.join(stageDirectory, 'runtime');
  const migrationScript = path.join(runtimeDirectory, 'apps', 'backend', 'src', 'database', 'migration-manifest.js');
  const destination = path.join(stageDirectory, 'dist', 'required-migrations.json');
  await fs.mkdir(path.dirname(destination), { recursive: true });
  command(process.execPath, [migrationScript], {
    cwd: stageDirectory,
    stdio: 'inherit',
    env: {
      DATABASE_URL: 'postgresql://swuniverse:release-builder@127.0.0.1:5432/swuniverse',
      MIGRATION_MANIFEST_OUTPUT: destination,
    },
  });
}

export async function copyFrontendPayload(source, destination, assetsDirectory) {
  const assetsRoot = await fs.realpath(assetsDirectory);
  await copyTree(source, destination, {
    filter: async (relativePath, _source, isFile) => {
      const parts = relativePath.split('/');
      if (parts[0] !== 'assets') return true;
      if (parts.includes('.git')) return false;
      if (!isFile) return true;
      const sourceAsset = path.join(assetsRoot, ...parts.slice(1));
      try {
        const details = await fs.stat(sourceAsset);
        if (details.isFile()) return false;
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      }
      return true;
    },
  });
}

async function releaseTreeFiles(root) {
  const rootReal = await fs.realpath(root);
  const result = {};
  async function visit(directory, prefix = '') {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      safeRelativePath(relativePath);
      if (entry.isDirectory()) await visit(path.join(directory, entry.name), relativePath);
      else if (entry.isFile() || entry.isSymbolicLink()) {
        const file = path.join(directory, entry.name);
        const details = await fs.stat(file);
        if (!details.isFile()) throw new Error(`Unerwarteter Dateityp im Release: ${relativePath}`);
        if (entry.isSymbolicLink() && !within(rootReal, await fs.realpath(file))) {
          throw new Error(`Release-Symlink verlässt das Release: ${relativePath}`);
        }
        result[relativePath] = await checksum(file);
      }
      else throw new Error(`Unerwarteter Dateityp im Release: ${relativePath}`);
    }
  }
  await visit(root);
  return result;
}

function nodeVersion(nodeBinary) {
  const version = command(nodeBinary, ['--version']).trim();
  if (!/^v24\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version)) {
    throw new Error(`Node.js 24-Binärdatei erforderlich, erhalten: ${version || '(keine Version)'}`);
  }
  return version;
}

export function parseArguments(args) {
  const options = { skipBuild: false };
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--skip-build') {
      options.skipBuild = true;
      continue;
    }
    if (argument !== '--output' && argument !== '--node-bin') throw new Error(`Unbekannte Option: ${argument}`);
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`Wert fehlt für ${argument}`);
    const key = argument === '--output' ? 'output' : 'nodeBin';
    if (options[key] !== undefined) throw new Error(`Option doppelt angegeben: ${argument}`);
    options[key] = value;
  }
  if (!options.output || !options.nodeBin) throw new Error('Aufruf: build-release.mjs --output <dir> --node-bin <linux-x64-node-file> [--skip-build]');
  return options;
}

export async function buildRelease({ output, nodeBin, skipBuild = false, root = workspaceRoot } = {}) {
  const workspace = path.resolve(root);
  const outputDirectory = path.resolve(output);
  const nodeBinary = path.resolve(nodeBin);
  if (!output || !nodeBin) throw new Error('--output und --node-bin sind erforderlich');
  const workspaceReal = await fs.realpath(workspace);
  const outputCanonical = await canonicalDestination(outputDirectory);
  const workspaceOutputDirectory = path.join(workspaceReal, 'output');
  const directWorkspaceOutput = path.dirname(outputCanonical) === workspaceOutputDirectory;
  if ((within(workspaceReal, outputCanonical) && !directWorkspaceOutput) || within(outputCanonical, workspaceReal)) {
    throw new Error('Release-Ausgabe muss außerhalb des Workspaces oder direkt in output/<name> liegen');
  }
  const outputParent = path.dirname(outputDirectory);
  await fs.mkdir(outputParent, { recursive: true });
  try {
    await fs.lstat(outputDirectory);
    throw new Error(`Release-Ausgabe existiert bereits: ${outputDirectory}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const targetNodeVersion = nodeVersion(nodeBinary);
  const releaseId = gitOutput(workspace, 'rev-parse', 'HEAD');
  const gameDataId = gitOutput(path.join(workspace, 'game-data'), 'rev-parse', 'HEAD');
  const assetsId = gitOutput(path.join(workspace, 'assets'), 'rev-parse', 'HEAD');
  for (const [label, value] of [['Release', releaseId], ['game-data', gameDataId], ['assets', assetsId]]) {
    if (!releaseIdPattern.test(value)) throw new Error(`${label}-ID ist keine vollständige Git-Revision`);
  }

  if (!skipBuild) {
    command('npm', ['exec', '--', 'nx', 'run', 'backend:build'], { cwd: workspace, stdio: 'inherit' });
    command('npm', ['exec', '--', 'nx', 'run', 'frontend:build'], { cwd: workspace, stdio: 'inherit' });
  }

  const backendBundle = path.join(workspace, 'apps', 'backend', 'dist', 'main.js');
  const frontendBuild = path.join(workspace, 'apps', 'frontend', 'dist');
  await fs.access(backendBundle);
  await fs.access(frontendBuild);
  const stageDirectory = path.join(outputParent, `.${path.basename(outputDirectory)}-${process.pid}-${Date.now()}.tmp`);
  await fs.mkdir(stageDirectory, { recursive: false });
  try {
    await fs.mkdir(path.join(stageDirectory, 'dist'), { recursive: true });
    await fs.mkdir(path.join(stageDirectory, 'node', 'bin'), { recursive: true });
    await fs.mkdir(path.join(stageDirectory, 'runtime'), { recursive: true });
    await copyFile(backendBundle, path.join(stageDirectory, 'dist', 'main.js'));
    await copyFile(nodeBinary, path.join(stageDirectory, 'node', 'bin', 'node'));
    await fs.writeFile(path.join(stageDirectory, 'package.json'), JSON.stringify({
      name: 'swuniverse-host-release', version: '0.0.0-release', private: true, type: 'commonjs',
    }, null, 2) + '\n');

    await compileRuntime(workspace, path.join(stageDirectory, 'runtime'));
    const runtimePackages = await copyRuntimeDependencies(workspace, stageDirectory);
    runtimePackages['node_modules/@swuniverse/shared'] = await createSharedRuntimePackage(stageDirectory);
    await migrationManifest(workspace, stageDirectory);
    await copyDeploymentScripts(workspace, stageDirectory);
    await copyTrackedFiles(path.join(workspace, 'game-data'), path.join(stageDirectory, 'game-data'));
    await copyFrontendPayload(frontendBuild, path.join(stageDirectory, 'frontend'), path.join(workspace, 'assets'));
    await fs.writeFile(path.join(stageDirectory, 'frontend', 'release-id'), releaseId);

    const assetsFiles = await assetFilesManifest(path.join(workspace, 'assets'));
    const files = await releaseTreeFiles(stageDirectory);
    const manifest = {
      formatVersion: 2,
      runtime: 'host',
      releaseId,
      gameDataId,
      assetsId,
      nodeVersion: targetNodeVersion,
      platform: 'linux',
      arch: 'x64',
      runtimePackages,
      files,
      assetsFiles,
    };
    await fs.writeFile(path.join(stageDirectory, 'release.json'), JSON.stringify(manifest, null, 2) + '\n');
    await fs.rename(stageDirectory, outputDirectory);
    return manifest;
  } catch (error) {
    await fs.rm(stageDirectory, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function main(args = process.argv.slice(2)) {
  const options = parseArguments(args);
  try {
    await buildRelease(options);
  } catch (error) {
    console.error(`Release-Erstellung fehlgeschlagen: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
