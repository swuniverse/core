import { spawn } from 'node:child_process';
import { promises as fs, openSync, closeSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const sha = /^[a-f0-9]{40}$/;
const digest = /^(?:ghcr\.io\/[\w./-]+@)?sha256:[a-f0-9]{64}$/;
const ts = ['node', '--require', 'ts-node/register', '--require', 'tsconfig-paths/register'];
const cli = 'apps/backend/src/database/deployment-cli.ts';
const maintenanceConfig = 'swuniverse.net {\n header Retry-After 60\n respond "Das Spiel wird aktualisiert. Bitte versuche es später erneut." 503\n}\nwiki.swuniverse.net {\n reverse_proxy wiki:3000\n}\nmail.swuniverse.net, autodiscover.swuniverse.net, autoconfig.swuniverse.net {\n reverse_proxy nginx-mailcow:8080\n}\n';

export class ProcessAdapter {
  async run(command, args, options = {}) {
    const outputFd = options.output ? openSync(options.output, 'w', 0o600) : null;
    const inputFd = options.inputFile ? openSync(options.inputFile, 'r') : null;
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: options.cwd, env: { ...process.env, ...options.env },
        detached: true, stdio: [inputFd ?? 'pipe', outputFd ?? 'pipe', 'pipe'],
      });
      if (outputFd !== null) closeSync(outputFd);
      if (inputFd !== null) closeSync(inputFd);
      let stdout = '', stderr = '', timedOut = false, inputError = false;
      let forceTimer;
      const stop = () => {
        try { process.kill(-child.pid, 'SIGTERM'); } catch { /* exited */ }
        if (!forceTimer) forceTimer = setTimeout(() => {
          try { process.kill(-child.pid, 'SIGKILL'); } catch { /* exited */ }
        }, 2000).unref();
      };
      const timer = setTimeout(() => {
        timedOut = true; stop();
      }, options.timeout ?? 120000);
      process.once('SIGTERM', stop); process.once('SIGINT', stop);
      const cleanup = () => { clearTimeout(timer); clearTimeout(forceTimer); process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop); };
      child.stdout?.on('data', data => { stdout += data; if (stdout.length > 32 * 1024 * 1024) stop(); });
      child.stderr?.on('data', data => { stderr += data; if (stderr.length > 4 * 1024 * 1024) stop(); });
      child.on('error', error => { cleanup(); reject(error); });
      child.on('close', async code => {
        cleanup();
        try {
          if (options.log) await fs.appendFile(options.log, stderr, { mode: 0o600 });
          if (code === 0 && !timedOut && !inputError) resolve(stdout.trim());
          else if (inputError) reject(new Error('Befehlseingabe konnte nicht übergeben werden'));
          else reject(new Error(timedOut ? 'Zeitlimit überschritten' : command + ' fehlgeschlagen'));
        } catch (error) { reject(error); }
      });
      child.stdin?.on('error', error => {
        // Fast commands may close an unused pipe before end(); never crash the deployment runner.
        if (error.code !== 'EPIPE' || options.input) { inputError = true; stop(); }
      });
      child.stdin?.end(options.input ?? '');
    });
  }
}

async function atomic(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + '.' + randomUUID();
  await fs.writeFile(temporary, content, { mode: 0o600 });
  await fs.rename(temporary, file);
}
async function checksum(file) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(file)) hash.update(block);
  return hash.digest('hex');
}
function seconds(value, fallback) {
  const result = Number(value ?? fallback);
  if (!Number.isSafeInteger(result) || result < 1 || result > 7200) throw new Error('Ungültiges Zeitlimit');
  return result * 1000;
}

export class ProductionDeployment {
  constructor({ root, checkout, envFile, release, backend, frontend, project = 'core', adapter = new ProcessAdapter(), timeouts = {} }) {
    this.root = path.resolve(root); this.checkout = path.resolve(checkout); this.envFile = path.resolve(envFile);
    this.release = release; this.backend = backend; this.frontend = frontend; this.project = project; this.adapter = adapter;
    this.stateDir = path.join(this.root, 'state'); this.caddyDir = path.join(this.root, 'proxy');
    this.log = path.join(this.stateDir, 'deployment.log');
    this.timeouts = { command: 120000, database: 1800000, health: 120000, ...timeouts };
    this.phase = 'preflight'; this.paused = false; this.probe = undefined; this.manifest = undefined;
    this.cancelled = false; this.cleaning = false;
    this.preserveOperation = false; this.failedPhase = undefined;
  }
  command(command, args, options = {}) {
    if (this.cancelled && !this.cleaning) throw new Error('Deployment abgebrochen');
    return this.adapter.run(command, args, { cwd: this.checkout, timeout: this.timeouts.command, log: this.log, ...options }).then(result => {
      if (this.cancelled && !this.cleaning) throw new Error('Deployment abgebrochen');
      return result;
    });
  }
  compose(args, { image = this.backend, frontend = this.frontend, checkout = this.checkout, ...options } = {}) {
    return this.command('docker', [
      'compose', '-p', this.project, '--project-directory', checkout, '--env-file', this.envFile,
      '-f', path.join(checkout, 'docker-compose.prod.yml'), '-f', path.join(checkout, 'docker-compose.migrate.prod.yml'), ...args,
    ], { ...options, env: { BACKEND_IMAGE: image, FRONTEND_IMAGE: frontend, RELEASE_ID: this.release,
      DEPLOYMENT_ROOT: this.root, CADDY_IMAGE: this.caddyImage ?? 'caddy:2-alpine',
      DEPLOYMENT_EVIDENCE_DIR: this.backup ?? path.join(this.stateDir, 'evidence'), ...options.env } });
  }
  async phaseStart(phase) {
    if (this.cancelled && !this.cleaning) throw new Error('Deployment abgebrochen');
    this.phase = phase; console.log('Deployment: ' + phase);
    await atomic(path.join(this.stateDir, 'operation.json'), JSON.stringify({
      phase, release: this.release, backup: this.backup, paused: this.paused,
      failedPhase: this.failedPhase,
    }) + '\n');
  }
  async preflight() {
    if (!sha.test(this.release) || !digest.test(this.backend) || !digest.test(this.frontend))
      throw new Error('Commit-ID und unveränderliche Image-Digests erforderlich');
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(this.project)) throw new Error('Ungültiger Compose-Projektname');
    await fs.access(this.envFile);
    await fs.mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(this.caddyDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(this.log, '', { mode: 0o600, flag: 'a' });
    let marker = false;
    try { await fs.access(path.join(this.stateDir, 'maintenance')); marker = true; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (marker) {
      let previousOperation;
      try { previousOperation = JSON.parse(await fs.readFile(path.join(this.stateDir, 'operation.json'), 'utf8')); }
      catch { /* Unknown maintenance must not be overwritten. */ }
      const safeRetry = previousOperation?.phase === 'failed' &&
        ['preflight', 'maintenance', 'backup', 'rehearsal'].includes(previousOperation.failedPhase);
      if (!safeRetry) {
        this.preserveOperation = true;
        throw new Error('Angehaltenes Deployment zuerst prüfen und ausdrücklich rücksichern; bestehender Betriebszustand bleibt erhalten');
      }
    }
    await this.phaseStart('preflight');
    if (await this.command('git', ['rev-parse', 'HEAD']) !== this.release) throw new Error('Checkout stimmt nicht mit Release überein');
    await this.command('git', ['diff', '--quiet', 'HEAD', '--', '.', ':!game-data', ':!assets']);
    const gameDataId = await this.command('git', ['-C', 'game-data', 'rev-parse', 'HEAD']);
    const assetsId = await this.command('git', ['-C', 'assets', 'rev-parse', 'HEAD']);
    for (const submodule of ['game-data', 'assets']) await this.command('git', ['-C', submodule, 'diff', '--quiet', 'HEAD']);
    const entries = await this.command('git', ['ls-tree', 'HEAD', 'game-data', 'assets']);
    if (!entries.includes(gameDataId) || !entries.includes(assetsId)) throw new Error('Submodulstand stimmt nicht mit Core überein');
    await this.command('node', ['scripts/check-catalog-ids.cjs']);
    const label = await this.command('docker', ['inspect', '--format', '{{ index .Config.Labels "com.docker.compose.project" }}', 'swuniverse-prod-db']);
    if (label !== this.project) throw new Error('Bestehendes DB-Volume gehört zu einem anderen Compose-Projekt');
    this.caddyImage = await this.command('docker', ['inspect', '--format', '{{.Image}}', 'swuniverse-prod-caddy']);
    if (!digest.test(this.caddyImage)) throw new Error('Bisheriges Proxy-Image fehlt');
    await this.compose(['config', '--quiet']);
    if (process.env.GHCR_TOKEN) await this.command('docker', ['login', 'ghcr.io', '-u', 'swuniverse', '--password-stdin'], { input: process.env.GHCR_TOKEN + '\n' });
    await this.compose(['pull', 'backend', 'frontend', 'migrate']);
    for (const image of [this.backend, this.frontend]) {
      const revision = await this.command('docker', ['image', 'inspect', '--format', '{{ index .Config.Labels "org.opencontainers.image.revision" }}', image]);
      if (revision !== this.release) throw new Error('Image gehört nicht zum Release');
    }
    this.manifest = { formatVersion: 1, releaseId: this.release, backendImage: this.backend, frontendImage: this.frontend,
      gameDataId, assetsId, checkout: this.checkout, project: this.project, caddyImage: this.caddyImage };
    const backendId = await this.command('docker', ['inspect', '--format', '{{.Image}}', 'swuniverse-prod-backend']);
    const frontendId = await this.command('docker', ['inspect', '--format', '{{.Image}}', 'swuniverse-prod-frontend']);
    if (!digest.test(backendId) || !digest.test(frontendId)) throw new Error('Vorherige Images fehlen');
    try { this.previous = JSON.parse(await fs.readFile(path.join(this.stateDir, 'active.json'), 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const previousDir = path.join(this.root, 'releases', 'bootstrap-' + randomUUID());
      await fs.mkdir(previousDir, { recursive: true, mode: 0o700 });
      const legacyRoot = path.join(this.root, 'core');
      for (const name of ['docker-compose.prod.yml', 'Caddyfile']) await fs.copyFile(path.join(legacyRoot, name), path.join(previousDir, name));
      await fs.cp(path.join(legacyRoot, 'game-data'), path.join(previousDir, 'game-data'), { recursive: true, filter: file => path.basename(file) !== '.git' });
      this.previous = { formatVersion: 1, releaseId: 'bootstrap', backendImage: backendId, frontendImage: frontendId,
        checkout: previousDir, project: this.project, legacy: true };
    }
    const previousBackendId = await this.command('docker', ['image', 'inspect', '--format', '{{.Id}}', this.previous.backendImage]);
    const previousFrontendId = await this.command('docker', ['image', 'inspect', '--format', '{{.Id}}', this.previous.frontendImage]);
    if (!digest.test(previousBackendId) || !digest.test(previousFrontendId) ||
        previousBackendId !== backendId || previousFrontendId !== frontendId)
      throw new Error('Laufende Images stimmen nicht mit dem aktiven Release überein');
    // A tar saved by ID can be restored without GHCR; repo digests may not survive docker load.
    this.previous = { ...this.previous, sourceBackendImage: this.previous.backendImage,
      sourceFrontendImage: this.previous.frontendImage, backendImage: previousBackendId, frontendImage: previousFrontendId };
    this.backup = path.join(this.root, 'backups', new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID());
    await fs.mkdir(this.backup, { recursive: true, mode: 0o700 });
    const available = await fs.statfs(this.backup);
    const size = Number(await this.sql("SELECT pg_database_size('swuniverse')"));
    if (!Number.isSafeInteger(size) || size < 0 || available.bavail * available.bsize < Math.max(256 * 1024 * 1024, size * 3))
      throw new Error('Zu wenig freier Speicher für Sicherung und Wiederherstellungsprobe');
    await atomic(path.join(this.backup, 'previous.json'), JSON.stringify(this.previous) + '\n');
    await atomic(path.join(this.backup, 'target.json'), JSON.stringify(this.manifest) + '\n');
    await this.command('docker', ['image', 'save', this.previous.backendImage, this.previous.frontendImage, this.caddyImage], {
      output: path.join(this.backup, 'images.tar'), timeout: this.timeouts.database,
    });
  }
  async reloadProxy(configuration) {
    await atomic(path.join(this.caddyDir, 'Caddyfile'), configuration);
    await this.compose(['up', '-d', '--no-deps', 'caddy']);
    await this.compose(['exec', '-T', 'caddy', 'caddy', 'validate', '--config', '/etc/caddy/deployment/Caddyfile']);
    await this.compose(['exec', '-T', 'caddy', 'caddy', 'reload', '--config', '/etc/caddy/deployment/Caddyfile']);
  }
  async enterMaintenance() {
    if (this.cancelled && !this.cleaning) throw new Error('Deployment abgebrochen');
    await atomic(path.join(this.stateDir, 'maintenance'), this.release + '\n');
    this.paused = true; await this.phaseStart('maintenance');
    await this.reloadProxy(maintenanceConfig);
    await this.compose(['stop', '-t', '60', 'backend']);
    const running = await this.command('docker', ['inspect', '--format', '{{.State.Running}}', 'swuniverse-prod-backend']);
    if (running !== 'false') throw new Error('Backend nicht vollständig gestoppt');
    await this.compose(['exec', '-T', 'db', 'pg_isready', '-U', 'swuniverse', '-d', 'swuniverse']);
    const otherWriters = await this.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='swuniverse' AND pid<>pg_backend_pid() AND backend_type='client backend'");
    if (otherWriters !== '0') throw new Error('Weitere DB-Verbindungen vorhanden; Migration gesperrt');
  }
  sql(query) {
    return this.compose(['exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'swuniverse', '-d', 'postgres', '-At', '-c', query]);
  }
  databaseCli(command, database = 'swuniverse', options = {}) {
    const args = ['run', '--rm', '--no-deps', '-T', '-e', 'DEPLOYMENT_DATABASE=' + database, 'migrate', ...ts, cli, command];
    if (['verify', 'compare'].includes(command)) args.push('/app/deployment-evidence/before.json');
    return this.oneOff(args, { timeout: this.timeouts.database, ...options });
  }
  async oneOff(args, options) {
    const name = 'swu-deployment-' + randomUUID();
    const commandArgs = [...args];
    commandArgs.splice(1, 0, '--name', name);
    try { return await this.compose(commandArgs, options); }
    catch (error) {
      // Killing the Docker CLI alone does not stop a one-off migration container.
      const cleaning = this.cleaning; this.cleaning = true;
      try { await this.command('docker', ['rm', '-f', name]); }
      catch {
        const remaining = await this.command('docker', ['ps', '-a', '--filter', 'name=^/' + name + '$', '--format', '{{.ID}}']);
        if (remaining) throw new Error('Runner-Abbruch konnte nicht bestätigt werden; Wartung beibehalten');
      }
      finally { this.cleaning = cleaning; }
      throw error;
    }
  }
  async restoreProbe() {
    this.probe = 'swu_probe_' + randomUUID().replaceAll('-', '');
    await this.sql('CREATE DATABASE "' + this.probe + '" OWNER swuniverse TEMPLATE template0');
    await this.compose(['exec', '-T', 'db', 'pg_restore', '-U', 'swuniverse', '-d', this.probe, '--exit-on-error', '--single-transaction'],
      { inputFile: path.join(this.backup, 'database.dump'), timeout: this.timeouts.database });
  }
  async saveBackup() {
    await this.phaseStart('backup');
    const dump = path.join(this.backup, 'database.dump');
    await this.compose(['exec', '-T', 'db', 'pg_dump', '-U', 'swuniverse', '-d', 'swuniverse', '-Fc'],
      { output: dump, timeout: this.timeouts.database });
    if (!(await fs.stat(dump)).size) throw new Error('Leere DB-Sicherung');
    await this.databaseCli('capture', 'swuniverse', { output: path.join(this.backup, 'before.json') });
    await this.command('docker', ['run', '--rm', '--entrypoint', 'sh', this.backend, '-c',
      'test -s apps/backend/src/database/deployment-cli.ts && test -s apps/backend/src/database/typeorm-migration.config.ts']);
    await this.restoreProbe(); await this.databaseCli('compare', this.probe);
    await this.phaseStart('rehearsal'); await this.migrate(this.probe);
    this.rehearsal = JSON.parse(await this.databaseCli('verify', this.probe));
    await atomic(path.join(this.backup, 'rehearsal.json'), JSON.stringify(this.rehearsal) + '\n');
    const checksums = {};
    for (const file of ['database.dump', 'images.tar', 'before.json', 'previous.json', 'target.json', 'rehearsal.json'])
      checksums[file] = await checksum(path.join(this.backup, file));
    await atomic(path.join(this.backup, 'checksums.json'), JSON.stringify(checksums) + '\n');
    await atomic(path.join(this.backup, 'restorable'), 'yes\n');
  }
  async verifyBackup() {
    await fs.access(path.join(this.backup, 'restorable'));
    const hashes = JSON.parse(await fs.readFile(path.join(this.backup, 'checksums.json'), 'utf8'));
    for (const file of ['database.dump', 'images.tar', 'before.json', 'previous.json', 'target.json', 'rehearsal.json'])
      if (await checksum(path.join(this.backup, file)) !== hashes[file]) throw new Error('Sicherungs-Prüfsumme stimmt nicht');
  }
  migrate(database) {
    return this.oneOff(['run', '--rm', '--no-deps', '-T', '-e', 'DEPLOYMENT_DATABASE=' + database, 'migrate',
      ...ts, './node_modules/typeorm/cli.js', 'migration:run', '-d', 'apps/backend/src/database/typeorm-migration.config.ts'],
    { timeout: this.timeouts.database, output: path.join(this.backup, 'migration-' + database + '.log') });
  }
  async migrateOriginal() {
    await this.verifyBackup();
    await this.phaseStart('migration'); await this.migrate('swuniverse');
    const verified = JSON.parse(await this.databaseCli('verify'));
    if (verified.catalogHash !== this.rehearsal.catalogHash || verified.stateHash !== this.rehearsal.stateHash)
      throw new Error('Original und Probe haben unterschiedliche Katalog- oder Spielwerte');
  }
  async health(legacy = false) {
    const endpoint = legacy ? '/api/factions' : '/api/health/ready';
    const code = 'fetch("http://127.0.0.1:3001' + endpoint + '",{signal:AbortSignal.timeout(5000)})' +
      '.then(async r=>{if(!r.ok)process.exit(1);' +
      (legacy ? '' : 'const v=await r.json();if(v.status!=="ok"||v.release!==process.env.RELEASE_ID)process.exit(1);') +
      '}).catch(()=>process.exit(1))';
    const until = Date.now() + this.timeouts.health;
    let last;
    do {
      try { await this.compose(['exec', '-T', 'backend', 'node', '-e', code], { timeout: Math.min(10000, this.timeouts.health) }); return; }
      catch (error) { last = error; await new Promise(resolve => setTimeout(resolve, Math.min(1000, this.timeouts.health))); }
    } while (Date.now() < until);
    throw last ?? new Error('Backend-Bereitschaftsprüfung fehlgeschlagen');
  }
  async legacyOverlay(previous) {
    const overlay = path.join(previous.checkout, 'rollback-images.yml');
    await atomic(overlay, 'services:\n  backend:\n    image: ' + previous.backendImage +
      '\n    environment:\n      DEPLOYMENT_STATE_DIR: /app/deployment-state\n    command: ["node", "--require", "/app/legacy-gate.cjs", "dist/main.js"]\n    volumes:\n' +
      '      - ' + JSON.stringify(this.stateDir + ':/app/deployment-state:ro') + '\n' +
      '      - ' + JSON.stringify(path.join(this.checkout, 'scripts/deployment/legacy-gate.cjs') + ':/app/legacy-gate.cjs:ro') +
      '\n  frontend:\n    image: ' + previous.frontendImage + '\n');
    return overlay;
  }
  async probePreviousApplication(previous) {
    const redisName = 'swu-probe-redis-' + randomUUID();
    const backendName = 'swu-probe-backend-' + randomUUID();
    const config = JSON.parse(await this.compose(['config', '--format', 'json']));
    const database = new URL(config.services.backend.environment.DATABASE_URL);
    database.pathname = '/' + this.probe;
    const environment = { DATABASE_URL: database.toString(), REDIS_URL: 'redis://' + redisName + ':6379',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', PUBLIC_URL: 'https://rehearsal.invalid',
      APP_BASE_URL: 'https://rehearsal.invalid', RELEASE_ID: previous.releaseId };
    const forwarded = Object.keys(environment).flatMap(key => ['-e', key]);
    try {
      await this.compose(['run', '--rm', '-d', '--no-deps', '--name', redisName, 'redis']);
      const run = ['run', '--rm', '-d', '--no-deps', '--name', backendName, ...forwarded, 'backend'];
      if (previous.legacy) {
        const overlay = await this.legacyOverlay(previous);
        await this.command('docker', ['compose', '-p', this.project, '--env-file', this.envFile,
          '-f', path.join(previous.checkout, 'docker-compose.prod.yml'), '-f', overlay, ...run], { env: environment });
      } else {
        await this.compose(run, { checkout: previous.checkout, image: previous.backendImage,
          frontend: previous.frontendImage, env: environment });
      }
      const endpoint = previous.legacy ? '/api/factions' : '/api/health/ready';
      const code = 'fetch("http://127.0.0.1:3001' + endpoint + '",{signal:AbortSignal.timeout(5000)})' +
        '.then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))';
      const deadline = Date.now() + this.timeouts.health;
      let healthy = false;
      do {
        if (this.cancelled) throw new Error('Deployment abgebrochen');
        try { await this.command('docker', ['exec', backendName, 'node', '-e', code], { timeout: Math.min(10000, this.timeouts.health) }); healthy = true; break; }
        catch { await new Promise(resolve => setTimeout(resolve, Math.min(1000, this.timeouts.health))); }
      } while (Date.now() < deadline);
      if (!healthy) throw new Error('Vorherige Anwendung auf Wiederherstellungskopie nicht bereit');
      await this.databaseCli('compare', this.probe);
      const assetCheck = previous.legacy ? 'test -s /srv/index.html' :
        'test "$(cat /srv/release-id)" = "$RELEASE_ID" && cd /srv && sha256sum -c assets.sha256 >/dev/null';
      await this.command('docker', ['run', '--rm', '--entrypoint', 'sh', '-e', 'RELEASE_ID', previous.frontendImage,
        '-c', assetCheck], { env: { RELEASE_ID: previous.releaseId } });
    } finally {
      // Neither a failed healthcheck nor a killed CLI may leave rehearsal jobs behind.
      const cleaning = this.cleaning; this.cleaning = true;
      try { await this.command('docker', ['rm', '-f', backendName, redisName]).catch(async () => {
        const remaining = await this.command('docker', ['ps', '-a', '--filter', 'name=^/' + backendName + '$',
          '--filter', 'name=^/' + redisName + '$', '--format', '{{.ID}}']);
        if (remaining) throw new Error('Probe-Container konnten nicht beendet werden; Wartung beibehalten');
      }); }
      finally { this.cleaning = cleaning; }
    }
  }
  async startCandidate() {
    await this.phaseStart('candidate'); await this.compose(['up', '-d', '--no-deps', 'backend', 'frontend']);
    await this.health();
    await this.compose(['exec', '-T', 'frontend', 'sh', '-c',
      'test "$(cat /srv/release-id)" = "$RELEASE_ID" && cd /srv && sha256sum -c assets.sha256 >/dev/null']);
    const started = JSON.parse(await this.databaseCli('verify'));
    if (started.catalogHash !== this.rehearsal.catalogHash || started.stateHash !== this.rehearsal.stateHash)
      throw new Error('Backend-Start hat Katalog- oder Spielwerte verändert');
  }
  async releaseTraffic(manifest) {
    await this.phaseStart('release');
    const online = await fs.readFile(path.join(manifest.checkout, 'Caddyfile'), 'utf8');
    await this.reloadProxy(online);
    // Finish every fallible persistence step while the application is still fenced.
    const activeFile = path.join(this.stateDir, 'active.json');
    let oldActive;
    try { oldActive = await fs.readFile(activeFile); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    try {
      await atomic(activeFile, JSON.stringify(manifest) + '\n');
      await atomic(path.join(this.stateDir, 'operation.json'), JSON.stringify({
        phase: 'complete', release: manifest.releaseId, backup: this.backup, paused: false,
      }) + '\n');
      if (this.cancelled) throw new Error('Deployment abgebrochen');
      await fs.unlink(path.join(this.stateDir, 'maintenance'));
    } catch (error) {
      if (oldActive) await atomic(activeFile, oldActive);
      else await fs.rm(activeFile, { force: true });
      throw error;
    }
    this.paused = false; this.phase = 'complete';
    console.log('Deployment: complete');
  }
  async cleanupProbe() {
    if (this.probe) { await this.sql('DROP DATABASE IF EXISTS "' + this.probe + '" WITH (FORCE)'); this.probe = undefined; }
  }
  async fail() {
    this.failedPhase = this.phase;
    this.cleaning = true;
    if (this.paused || this.phase === 'release') {
      await atomic(path.join(this.stateDir, 'maintenance'), 'failed\n'); this.paused = true;
      await this.compose(['stop', '-t', '60', 'backend']).catch(() => {});
      await this.reloadProxy(maintenanceConfig).catch(() => {});
    }
    await this.phaseStart('failed');
  }
  async deploy() {
    try {
      await this.preflight(); await this.enterMaintenance(); await this.saveBackup(); await this.migrateOriginal();
      await this.startCandidate(); await this.cleanupProbe(); await this.releaseTraffic(this.manifest);
      return this.backup;
    } catch (error) { if (!this.preserveOperation) await this.fail().catch(() => {}); throw error; }
  }
  async restore(backup) {
    this.backup = path.resolve(backup);
    if (path.dirname(this.backup) !== path.join(this.root, 'backups')) throw new Error('Sicherung muss im Deployment-Verzeichnis liegen');
    await this.verifyBackup();
    const previous = JSON.parse(await fs.readFile(path.join(this.backup, 'previous.json'), 'utf8'));
    const target = JSON.parse(await fs.readFile(path.join(this.backup, 'target.json'), 'utf8'));
    this.release = target.releaseId; this.backend = target.backendImage; this.frontend = target.frontendImage;
    this.checkout = target.checkout; this.project = target.project;
    this.caddyImage = target.caddyImage;
    await fs.mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    try {
      await this.enterMaintenance(); await this.phaseStart('restore-probe');
      await this.restoreProbe(); await this.databaseCli('compare', this.probe);
      await this.command('docker', ['image', 'load', '-i', path.join(this.backup, 'images.tar')], { timeout: this.timeouts.database });
      await this.probePreviousApplication(previous);
      await this.phaseStart('restore');
      await this.compose(['exec', '-T', 'db', 'pg_dump', '-U', 'swuniverse', '-d', 'swuniverse', '-Fc'],
        { output: path.join(this.backup, 'pre-restore-current.dump'), timeout: this.timeouts.database });
      await this.sql('DROP DATABASE "swuniverse" WITH (FORCE)');
      await this.sql('CREATE DATABASE "swuniverse" OWNER swuniverse TEMPLATE template0');
      await this.compose(['exec', '-T', 'db', 'pg_restore', '-U', 'swuniverse', '-d', 'swuniverse', '--exit-on-error', '--single-transaction'],
        { inputFile: path.join(this.backup, 'database.dump'), timeout: this.timeouts.database });
      await this.databaseCli('compare');
      if (previous.legacy) {
        const overlay = await this.legacyOverlay(previous);
        await this.command('docker', ['compose', '-p', this.project, '--env-file', this.envFile,
          '-f', path.join(previous.checkout, 'docker-compose.prod.yml'), '-f', overlay, 'up', '-d', '--no-deps', 'backend', 'frontend']);
      } else {
        this.release = previous.releaseId;
        await this.compose(['up', '-d', '--no-deps', 'backend', 'frontend'], {
          image: previous.backendImage, frontend: previous.frontendImage, checkout: previous.checkout, env: { RELEASE_ID: previous.releaseId },
        });
      }
      await this.health(previous.legacy); await this.cleanupProbe(); await this.releaseTraffic(previous);
    } catch (error) { await this.fail().catch(() => {}); throw error; }
  }
}

export async function main() {
  const [action = 'deploy', backup] = process.argv.slice(2);
  const root = process.env.DEPLOYMENT_ROOT ?? '/opt/swuniverse';
  const deployment = new ProductionDeployment({
    root, checkout: process.cwd(), envFile: process.env.DEPLOYMENT_ENV_FILE ?? path.join(root, 'config', '.env.production'),
    release: process.env.RELEASE_ID, backend: process.env.BACKEND_IMAGE, frontend: process.env.FRONTEND_IMAGE,
    project: process.env.COMPOSE_PROJECT_NAME ?? 'core',
    timeouts: { command: seconds(process.env.DEPLOYMENT_COMMAND_TIMEOUT, 120),
      database: seconds(process.env.DEPLOYMENT_DATABASE_TIMEOUT, 1800), health: seconds(process.env.DEPLOYMENT_HEALTH_TIMEOUT, 120) },
  });
  const cancel = () => { deployment.cancelled = true; };
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
  if (action === 'deploy') await deployment.deploy();
  else if (action === 'restore' && backup) await deployment.restore(backup);
  else throw new Error('Aufruf: deploy-remote.sh [deploy | restore <sicherungsverzeichnis>]');
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('Deployment fehlgeschlagen: ' + error.message); process.exitCode = 1; });
}
