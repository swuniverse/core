import { promises as fs } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ProductionDeployment as DockerDeployment, ProcessAdapter } from './docker-production.mjs';
import { checksum, verifyRelease, verifyAssets } from './release-files.mjs';
import { backendEnvironment, environmentFile, systemdUnit, onlineCaddy, maintenanceCaddy, serviceUser } from './host-config.mjs';

export { ProcessAdapter };
const SHA = /^[a-f0-9]{40}$/;
const IMAGE = /^sha256:[a-f0-9]{64}$/;
const service = 'swuniverse-backend.service';
const runtimeCli = 'runtime/apps/backend/src/database/deployment-cli.js';
const migrationConfig = 'runtime/apps/backend/src/database/typeorm-migration.config.js';

async function atomic(file, value, mode = 0o600) {
  const temporary = file + '.' + randomUUID();
  await fs.writeFile(temporary, value, { mode });
  await fs.rename(temporary, file);
}
async function exists(file) {
  try { await fs.access(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
function timeout(value, fallback) {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number < 1 || number > 7200) throw new Error('Ungültiges Zeitlimit');
  return number * 1000;
}

export class ProductionDeployment extends DockerDeployment {
  constructor(options) {
    super(options);
    this.node = path.join(this.checkout, 'node', 'bin', 'node');
    this.assetsRoot = path.join(this.root, 'static-assets');
  }
  compose(args, options = {}) {
    return this.command('docker', ['compose', '-p', this.project, '--project-directory', this.checkout,
      '--env-file', this.envFile, '-f', path.join(this.checkout, 'docker-compose.prod.yml'), ...args], {
      ...options, env: { DEPLOYMENT_ROOT: this.root, CADDY_IMAGE: this.caddyImage,
        DB_IMAGE: this.dbImage, REDIS_IMAGE: this.redisImage, BACKEND_BIND_HOST: this.bindHost, ...options.env },
    });
  }
  async inspect(name) {
    const rows = JSON.parse(await this.command('docker', ['inspect', name]));
    if (!rows[0]) throw new Error('Container fehlt: ' + name);
    return rows[0];
  }
  serviceState() { return this.command('systemctl', ['show', service, '--property=MainPID', '--value']); }
  sql(query, database = 'postgres') {
    return this.compose(['exec', '-T', 'db', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'swuniverse', '-d', database, '-At', '-c', query]);
  }
  async checkHost() {
    if (await this.command('id', ['-u']) !== '0') throw new Error('Deployment als root ausführen; Backend läuft als swuniverse');
    if (await this.command('uname', ['-m']) !== 'x86_64' || await this.command('uname', ['-s']) !== 'Linux') throw new Error('Release benötigt Linux x86_64');
    await this.command('getent', ['passwd', serviceUser]);
    await this.command('systemctl', ['cat', service]);
    const version = await this.command(this.node, ['--version']);
    if (version !== this.manifest.nodeVersion || !/^v24\./.test(version)) throw new Error('Node-Version passt nicht zum Release');
    if (await this.command(this.node, ['-p', 'process.platform + " " + process.arch']) !== 'linux x64') throw new Error('Node-Binärdatei benötigt Linux x64');
    await this.command(this.node, ['-e', 'require("bcrypt").hashSync("release-probe",4)']);
    for (const directory of [this.root, path.join(this.root, 'releases'), this.stateDir, path.join(this.root, 'data')]) {
      await this.command('runuser', ['-u', serviceUser, '--', 'test', '-x', directory]);
    }
    const installedUnit = await fs.readFile('/etc/systemd/system/' + service, 'utf8');
    if (installedUnit !== systemdUnit(this.root)) throw new Error('systemd-Unit aktualisieren: install-host');
  }
  async preflight({ readOnly = false } = {}) {
    // Preserve recovery evidence even if candidate files or host checks are broken.
    let retryPrevious;
    if (await exists(path.join(this.stateDir, 'maintenance'))) {
      this.preserveOperation = true;
      let journal;
      try { journal = JSON.parse(await fs.readFile(path.join(this.stateDir, 'operation.json'), 'utf8')); } catch { /* unknown fence */ }
      if (!(journal?.phase === 'failed' && ['preflight', 'maintenance', 'backup', 'rehearsal'].includes(journal.failedPhase))) {
        throw new Error('Angehaltenes Deployment zuerst ausdrücklich wiederherstellen; Journal bleibt erhalten');
      }
      if (journal.backup && path.dirname(journal.backup) === path.join(this.root, 'backups')) {
        retryPrevious = JSON.parse(await fs.readFile(path.join(journal.backup, 'previous.json'), 'utf8'));
      }
      this.paused = true;
      this.backup = journal.backup;
    }
    this.manifest = await verifyRelease(this.checkout, this.release);
    this.release = this.manifest.releaseId;
    if (this.checkout !== path.join(this.root, 'releases', this.release)) throw new Error('Release muss im unveränderlichen Release-Verzeichnis liegen');
    if (await fs.realpath(this.checkout) !== this.checkout) throw new Error('Release-Verzeichnis darf kein Symlink sein');
    if (this.project !== 'core') throw new Error('Compose-Projekt core erforderlich');
    this.manifest = { ...this.manifest, checkout: this.checkout, project: this.project };
    await verifyAssets(path.join(this.assetsRoot, this.manifest.assetsId), this.manifest);
    const db = await this.inspect('swuniverse-prod-db');
    if (db.Config.Labels?.['com.docker.compose.project'] !== this.project) throw new Error('Bestehendes DB-Volume gehört zu anderem Compose-Projekt');
    const mount = db.Mounts.find(row => row.Destination === '/var/lib/postgresql/data');
    if (mount?.Type !== 'volume' || mount.Name !== 'core_postgres_data') throw new Error('Bestehendes PostgreSQL-Volume unerwartet');
    this.dbVolume = { name: mount.Name, source: mount.Source };
    const redis = await this.inspect('swuniverse-prod-redis');
    const caddy = await this.inspect('swuniverse-prod-caddy');
    for (const [destination, name] of [['/data', 'core_caddy_data'], ['/config', 'core_caddy_config']]) {
      const volume = caddy.Mounts.find(row => row.Destination === destination);
      if (volume?.Type !== 'volume' || volume.Name !== name) throw new Error('Bestehendes Caddy-Zertifikats-/Konfigurationsvolume unerwartet');
    }
    this.dbImage = db.Image; this.redisImage = redis.Image; this.caddyImage = caddy.Image;
    for (const image of [this.dbImage, this.redisImage, this.caddyImage]) if (!IMAGE.test(image)) throw new Error('Installiertes Infrastruktur-Image fehlt');
    const network = JSON.parse(await this.command('docker', ['network', 'inspect', this.project + '_default']))[0];
    this.bindHost = network?.IPAM?.Config?.[0]?.Gateway;
    if (net.isIP(this.bindHost) !== 4 || !/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(this.bindHost)) throw new Error('Private Docker-Bridge-Adresse fehlt');
    this.environment = await backendEnvironment(this.envFile, this.root, this.release, this.bindHost);
    this.manifest = { ...this.manifest, caddyImage: this.caddyImage, dbImage: this.dbImage, redisImage: this.redisImage,
      bindHost: this.bindHost, dbVolume: this.dbVolume };
    await this.checkHost(); await this.compose(['config', '--quiet']);
    let active;
    if (await exists(path.join(this.stateDir, 'active.json'))) active = JSON.parse(await fs.readFile(path.join(this.stateDir, 'active.json'), 'utf8'));
    if (active?.runtime === 'host') {
      if (!SHA.test(active.releaseId) || active.checkout !== path.join(this.root, 'releases', active.releaseId)) throw new Error('Aktives Release ungültig');
      await verifyRelease(active.checkout, active.releaseId);
      await verifyAssets(path.join(this.assetsRoot, active.assetsId), active);
      if (await fs.realpath(path.join(this.root, 'current')) !== active.checkout) throw new Error('Aktiver Release-Verweis passt nicht');
      if (caddy.Image !== active.caddyImage) throw new Error('Installierter Proxy passt nicht zum aktiven Release');
      const pid = await this.serviceState();
      if (pid !== '0' && await this.command('readlink', ['-f', '/proc/' + pid + '/cwd']) !== active.checkout) throw new Error('Laufender Backend-Prozess gehört nicht zum aktiven Release');
      const oldRunning = await this.command('docker', ['ps', '--filter', 'name=^/swuniverse-prod-backend$', '--format', '{{.Names}}']);
      if (oldRunning) throw new Error('Docker-Backend läuft gleichzeitig mit dem Host-Release');
      this.previous = active;
    } else {
      if (await this.serviceState() !== '0') throw new Error('Unverzeichneter Host-Backendprozess läuft');
      const backend = await this.inspect('swuniverse-prod-backend');
      const frontend = await this.inspect('swuniverse-prod-frontend');
      const ready = await this.command('docker', ['exec', 'swuniverse-prod-backend', 'node', '-e',
        'fetch("http://127.0.0.1:3001/api/health/ready",{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'])
        .then(() => true).catch(() => false);
      const installedRelease = backend.Config.Env.find(value => value.startsWith('RELEASE_ID='))?.slice('RELEASE_ID='.length);
      this.previous = { formatVersion: 1, runtime: 'docker', legacy: !ready, releaseId: active?.releaseId || installedRelease || 'bootstrap',
        backendImage: backend.Image, frontendImage: frontend.Image, project: this.project,
        containers: { backend, frontend, redis }, caddyImage: this.caddyImage };
      for (const image of [backend.Image, frontend.Image]) if (!IMAGE.test(image)) throw new Error('Vorherige Anwendungsimages fehlen');
    }
    if (retryPrevious) {
      if (retryPrevious.runtime !== this.previous.runtime || retryPrevious.backendImage !== this.previous.backendImage || retryPrevious.releaseId !== this.previous.releaseId) {
        throw new Error('Vorheriger Stand wurde nach fehlgeschlagenem Deployment verändert');
      }
      this.previous = retryPrevious;
    }
    this.previous.onlineConfig = this.previous.runtime === 'host' ? onlineCaddy(this.previous) : this.previous.onlineConfig ||
      await this.command('docker', ['exec', 'swuniverse-prod-caddy', 'cat', caddy.Config.Cmd?.includes('/etc/caddy/deployment/Caddyfile') ?
        '/etc/caddy/deployment/Caddyfile' : '/etc/caddy/Caddyfile']);
    const images = [this.caddyImage, this.dbImage, this.redisImage];
    if (this.previous.runtime === 'docker') images.push(this.previous.backendImage, this.previous.frontendImage);
    let requiredSpace = 512 * 1024 * 1024;
    for (const image of new Set(images)) {
      const size = Number(await this.command('docker', ['image', 'inspect', '--format', '{{.Size}}', image]));
      if (!Number.isSafeInteger(size) || size < 1) throw new Error('Image-Größe konnte nicht geprüft werden');
      requiredSpace += size;
    }
    const treeSize = async (directory, files) => (await Promise.all(Object.keys(files).map(async name =>
      (await fs.stat(path.join(directory, name))).size))).reduce((sum, value) => sum + value, 0);
    requiredSpace += await treeSize(this.checkout, this.manifest.files);
    if (this.previous.runtime === 'host') {
      requiredSpace += await treeSize(this.previous.checkout, this.previous.files);
      requiredSpace += await treeSize(path.join(this.assetsRoot, this.previous.assetsId), this.previous.assetsFiles);
    }
    const disk = await fs.statfs(this.root);
    const size = Number(await this.sql("SELECT pg_database_size('swuniverse')"));
    if (!Number.isSafeInteger(size) || size < 0 || disk.bavail * disk.bsize < requiredSpace + size * 4) throw new Error('Zu wenig Speicher für Anwendungsarchive, DB-Sicherung und Probe');
    if (readOnly) return this.manifest;
    this.preserveOperation = false;
    await this.phaseStart('preflight');
    this.backup = path.join(this.root, 'backups', new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID());
    await fs.mkdir(this.backup, { recursive: true, mode: 0o700 });
    if (this.previous.runtime === 'docker') {
      this.previous.checkout = path.join(this.root, 'releases', 'bootstrap-' + randomUUID());
      await fs.mkdir(this.previous.checkout, { mode: 0o700 });
      await this.snapshotDocker(this.previous);
    }
    await atomic(path.join(this.backup, 'previous.json'), JSON.stringify(this.previous) + '\n');
    await atomic(path.join(this.backup, 'target.json'), JSON.stringify(this.manifest) + '\n');
    await this.command('docker', ['image', 'save', ...new Set(images)], { output: path.join(this.backup, 'images.tar'), timeout: this.timeouts.database });
    await this.archive(this.checkout, path.join(this.backup, 'target-release.tar.gz'));
    if (this.previous.runtime === 'host') {
      await this.archive(this.previous.checkout, path.join(this.backup, 'previous-release.tar.gz'));
      await this.archive(path.join(this.assetsRoot, this.previous.assetsId), path.join(this.backup, 'previous-assets.tar.gz'));
    }
  }
  async snapshotDocker(previous) {
    const services = {};
    for (const [name, container] of Object.entries(previous.containers)) {
      services[name] = { image: container.Image, environment: Object.fromEntries(container.Config.Env.map(value => {
        const split = value.indexOf('='); return [value.slice(0, split), value.slice(split + 1)];
      })), networks: ['default'], restart: 'no' };
      if (name === 'backend') services[name].ports = ['127.0.0.1:3001:3001'];
      services[name].volumes = container.Mounts.filter(m => !['/app/deployment-state', '/app/legacy-gate.cjs'].includes(m.Destination))
        .map(m => ({ type: 'bind', source: m.Source, target: m.Destination, read_only: !m.RW }));
      if (container.Config.Entrypoint?.length) services[name].entrypoint = container.Config.Entrypoint;
      if (container.Config.Cmd?.length) services[name].command = container.Config.Cmd;
      if (container.Config.WorkingDir) services[name].working_dir = container.Config.WorkingDir;
      if (container.Config.User) services[name].user = container.Config.User;
      if (container.HostConfig.Init) services[name].init = true;
      if (container.HostConfig.ReadonlyRootfs) services[name].read_only = true;
    }
    await atomic(path.join(previous.checkout, 'docker-compose.prod.yml'), JSON.stringify({ services,
      networks: { default: { external: true, name: this.project + '_default' } } }) + '\n');
    await atomic(path.join(previous.checkout, 'Caddyfile'), previous.onlineConfig);
  }
  archive(directory, destination) { return this.command('tar', ['-czf', destination, '-C', directory, '.'], { timeout: this.timeouts.database }); }
  async extract(archive, destination) {
    const entries = await this.command('tar', ['-tzf', archive], { cwd: this.root, timeout: this.timeouts.database });
    if (entries.split('\n').some(row => row.startsWith('/') || row.split('/').includes('..'))) throw new Error('Ungültiger Archivpfad');
    await fs.mkdir(destination, { recursive: true, mode: 0o755 });
    await this.command('tar', ['-xzf', archive, '--no-same-owner', '-C', destination], { cwd: this.root, timeout: this.timeouts.database });
  }
  async promoteRestored(staging, destination) {
    // Replacement is explicit recovery work, and only happens after all writers are fenced.
    if (!this.paused) throw new Error('Release-Wiederherstellung benötigt Wartungsmodus');
    if (await exists(destination)) await fs.rename(destination, destination + '.pre-restore-' + randomUUID());
    await fs.rename(staging, destination);
  }
  async reloadProxy(configuration) {
    await atomic(path.join(this.caddyDir, 'Caddyfile'), configuration);
    await this.compose(['up', '-d', '--no-deps', '--pull', 'never', 'caddy']);
    await this.command('docker', ['exec', 'swuniverse-prod-caddy', 'caddy', 'validate', '--config', '/etc/caddy/deployment/Caddyfile']);
    await this.command('docker', ['exec', 'swuniverse-prod-caddy', 'caddy', 'reload', '--config', '/etc/caddy/deployment/Caddyfile']);
  }
  async stopBackends() {
    await this.command('systemctl', ['stop', service]);
    if (await this.serviceState() !== '0') throw new Error('Host-Backend nicht vollständig gestoppt');
    const names = await this.command('docker', ['ps', '-a', '--filter', 'name=^/swuniverse-prod-backend$', '--format', '{{.Names}}']);
    if (names) {
      await this.command('docker', ['stop', '-t', '60', 'swuniverse-prod-backend']);
      if ((await this.inspect('swuniverse-prod-backend')).State.Running) throw new Error('Docker-Backend läuft weiter');
    }
  }
  async enterMaintenance() {
    await atomic(path.join(this.stateDir, 'maintenance'), this.release + '\n');
    this.paused = true; await this.phaseStart('maintenance');
    await this.reloadProxy(maintenanceCaddy); await this.stopBackends();
    await this.compose(['exec', '-T', 'db', 'pg_isready', '-U', 'swuniverse', '-d', 'swuniverse']);
    if (await this.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='swuniverse' AND pid<>pg_backend_pid() AND backend_type='client backend'") !== '0') throw new Error('Weitere DB-Verbindungen vorhanden');
  }
  async infrastructure() {
    if (this.previous.runtime === 'docker') {
      await this.command('docker', ['update', '--restart=no', 'swuniverse-prod-backend', 'swuniverse-prod-frontend']);
      await this.command('docker', ['stop', '-t', '60', 'swuniverse-prod-frontend']);
    }
    await this.compose(['up', '-d', '--no-deps', '--pull', 'never', '--wait', 'db', 'redis']);
    const db = await this.inspect('swuniverse-prod-db');
    const mount = db.Mounts.find(row => row.Destination === '/var/lib/postgresql/data');
    if (mount?.Name !== this.dbVolume.name || mount.Source !== this.dbVolume.source) throw new Error('PostgreSQL-Volume wurde verändert');
  }
  databaseCli(command, database = 'swuniverse', options = {}) {
    const args = [runtimeCli, command];
    if (['compare', 'verify'].includes(command)) args.push(path.join(this.backup, 'before.json'));
    return this.command(this.node, args, { timeout: this.timeouts.database,
      ...options, env: { ...this.environment, DEPLOYMENT_DATABASE: database, ...options.env } });
  }
  migrate(database) {
    return this.command(this.node, ['node_modules/typeorm/cli.js', 'migration:run', '-d', migrationConfig], {
      timeout: this.timeouts.database, output: path.join(this.backup, 'migration-' + database + '.log'),
      env: { ...this.environment, DEPLOYMENT_DATABASE: database },
    });
  }
  async saveBackup() {
    await this.phaseStart('backup');
    await this.compose(['exec', '-T', 'db', 'pg_dump', '-U', 'swuniverse', '-d', 'swuniverse', '-Fc'],
      { output: path.join(this.backup, 'database.dump'), timeout: this.timeouts.database });
    if (!(await fs.stat(path.join(this.backup, 'database.dump'))).size) throw new Error('Leere DB-Sicherung');
    const uploads = path.join(this.root, 'data', 'alliance-assets');
    if (this.previous.runtime === 'docker') {
      const imported = path.join(this.backup, 'docker-uploads');
      const container = this.previous.containers.backend;
      const env = container.Config.Env.find(value => value.startsWith('ALLIANCE_ASSET_DIR='));
      const original = env?.slice('ALLIANCE_ASSET_DIR='.length) || path.posix.join(container.Config.WorkingDir || '/app', 'data/alliance-assets');
      const files = await this.command('docker', ['cp', 'swuniverse-prod-backend:' + original + '/.', imported]).then(() => true).catch(async () => {
        const references = await this.sql('SELECT count(*) FROM public.alliances WHERE "bannerKey" IS NOT NULL', 'swuniverse');
        if (references !== '0') throw new Error('Vorhandene Allianzbanner konnten nicht gesichert werden');
        return false;
      });
      if (files) await fs.cp(imported, uploads, { recursive: true });
    }
    await fs.mkdir(uploads, { recursive: true, mode: 0o750 });
    await this.archive(uploads, path.join(this.backup, 'uploads.tar.gz'));
    await this.command('chown', ['-R', serviceUser + ':' + serviceUser, path.join(this.root, 'data')]);
    await this.infrastructure();
    await this.databaseCli('capture', 'swuniverse', { output: path.join(this.backup, 'before.json') });
    await this.restoreProbe(); await this.databaseCli('compare', this.probe);
    await this.phaseStart('rehearsal'); await this.migrate(this.probe);
    this.rehearsal = JSON.parse(await this.databaseCli('verify', this.probe));
    await atomic(path.join(this.backup, 'rehearsal.json'), JSON.stringify(this.rehearsal) + '\n');
    await this.sealBackup();
  }
  async sealBackup() {
    const required = ['database.dump', 'images.tar', 'before.json', 'previous.json', 'target.json', 'rehearsal.json', 'target-release.tar.gz', 'uploads.tar.gz'];
    if (this.previous.runtime === 'host') required.push('previous-release.tar.gz', 'previous-assets.tar.gz');
    if (this.previous.runtime === 'docker') {
      await this.archive(this.previous.checkout, path.join(this.backup, 'previous-docker.tar.gz')); required.push('previous-docker.tar.gz');
    }
    const hashes = {};
    for (const file of required) hashes[file] = await checksum(path.join(this.backup, file));
    await atomic(path.join(this.backup, 'checksums.json'), JSON.stringify(hashes) + '\n');
    await atomic(path.join(this.backup, 'restorable'), 'yes\n');
  }
  async verifyBackup() {
    await fs.access(path.join(this.backup, 'restorable'));
    const hashes = JSON.parse(await fs.readFile(path.join(this.backup, 'checksums.json'), 'utf8'));
    const required = ['database.dump', 'images.tar', 'before.json', 'previous.json', 'target.json', 'rehearsal.json', 'target-release.tar.gz', 'uploads.tar.gz'];
    if (required.some(key => !hashes[key])) throw new Error('Sicherung unvollständig');
    for (const [name, hash] of Object.entries(hashes)) {
      if (!/^[a-z][a-z.-]+$/.test(name) || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Ungültiges Sicherungsmanifest');
      if (await checksum(path.join(this.backup, name)) !== hash) throw new Error('Sicherungs-Prüfsumme stimmt nicht');
    }
    const previous = JSON.parse(await fs.readFile(path.join(this.backup, 'previous.json'), 'utf8'));
    if (previous.runtime === 'host' && (!hashes['previous-release.tar.gz'] || !hashes['previous-assets.tar.gz'])) throw new Error('Vorheriges Release fehlt');
    if (previous.runtime === 'docker' && !hashes['previous-docker.tar.gz']) throw new Error('Docker-Rückkehr fehlt');
  }
  async switchCurrent(manifest) {
    const temporary = path.join(this.root, 'current-' + randomUUID());
    await fs.symlink(manifest.checkout, temporary); await fs.rename(temporary, path.join(this.root, 'current'));
    const values = await backendEnvironment(this.envFile, this.root, manifest.releaseId, this.bindHost);
    await atomic(path.join(this.root, 'config', 'backend.env'), environmentFile(values)); this.environment = values;
  }
  async health(legacy = false, { host = this.bindHost, port = 3001, release = this.release } = {}) {
    const address = 'http://' + host + ':' + port + (legacy ? '/api/factions' : '/api/health/ready');
    const code = 'fetch(process.env.SWU_HEALTH_URL,{signal:AbortSignal.timeout(5000)}).then(async r=>{if(!r.ok)process.exit(1);' +
      (legacy ? '' : 'const v=await r.json();if(v.status!=="ok"||v.release!==process.env.RELEASE_ID)process.exit(1);') + '}).catch(()=>process.exit(1))';
    const until = Date.now() + this.timeouts.health;
    let last;
    do {
      try { await this.command(this.node, ['-e', code], { timeout: Math.min(10000, this.timeouts.health), env: { SWU_HEALTH_URL: address, RELEASE_ID: release } }); return; }
      catch (error) { last = error; await new Promise(resolve => setTimeout(resolve, Math.min(1000, this.timeouts.health))); }
    } while (Date.now() < until);
    throw last || new Error('Backend nicht bereit');
  }
  async startCandidate() {
    await this.phaseStart('candidate'); await this.switchCurrent(this.manifest);
    await this.command('systemctl', ['start', service]); await this.health();
    await verifyRelease(this.checkout, this.release); await verifyAssets(path.join(this.assetsRoot, this.manifest.assetsId), this.manifest);
    const started = JSON.parse(await this.databaseCli('verify'));
    if (started.catalogHash !== this.rehearsal.catalogHash || started.stateHash !== this.rehearsal.stateHash) throw new Error('Backend-Start hat Spielwerte verändert');
    await this.command('docker', ['exec', 'swuniverse-prod-caddy', 'wget', '-q', '-O', '-', 'http://swu-backend-host:3001/api/health/ready']);
  }
  async releaseTraffic(manifest) {
    await this.phaseStart('release'); await this.reloadProxy(manifest.runtime === 'host' ? onlineCaddy(manifest) : manifest.onlineConfig);
    const activeFile = path.join(this.stateDir, 'active.json');
    const old = await exists(activeFile) ? await fs.readFile(activeFile) : null;
    try {
      await this.command('systemctl', [manifest.runtime === 'host' ? 'enable' : 'disable', service]);
      await atomic(activeFile, JSON.stringify(manifest) + '\n');
      await atomic(path.join(this.stateDir, 'operation.json'), JSON.stringify({ phase: 'complete', release: manifest.releaseId, backup: this.backup, paused: false }) + '\n');
      if (this.cancelled) throw new Error('Deployment abgebrochen'); await fs.unlink(path.join(this.stateDir, 'maintenance'));
    } catch (error) {
      if (old) await atomic(activeFile, old); else await fs.rm(activeFile, { force: true }); throw error;
    }
    this.paused = false; this.phase = 'complete'; console.log('Deployment: complete');
  }
  async fail() {
    this.failedPhase = this.phase; this.cleaning = true;
    if (this.paused || this.phase === 'release') {
      await atomic(path.join(this.stateDir, 'maintenance'), 'failed\n'); this.paused = true;
      await this.stopBackends().catch(() => {}); await this.reloadProxy(maintenanceCaddy).catch(() => {});
    }
    await this.phaseStart('failed');
  }
  async probePreviousApplication(previous) {
    if (previous.runtime === 'docker') {
      const runner = new DockerDeployment({ root: this.root, checkout: this.checkout, envFile: this.envFile,
        release: previous.releaseId, backend: previous.backendImage, frontend: previous.frontendImage, adapter: this.adapter, timeouts: this.timeouts });
      runner.probe = this.probe; runner.backup = this.backup;
      runner.compose = (args, options = {}) => this.command('docker', ['compose', '-p', this.project, '--env-file', this.envFile,
        '-f', path.join(previous.checkout, 'docker-compose.prod.yml'), ...args], { ...options,
        env: { BACKEND_IMAGE: previous.backendImage, FRONTEND_IMAGE: previous.frontendImage, RELEASE_ID: previous.releaseId, ...options.env } });
      runner.databaseCli = (...args) => this.databaseCli(...args);
      await runner.probePreviousApplication(previous); return;
    }
    await verifyRelease(previous.checkout, previous.releaseId); await verifyAssets(path.join(this.assetsRoot, previous.assetsId), previous);
    const name = 'swu-host-probe-' + randomUUID(), redis = 'swu-redis-probe-' + randomUUID();
    const file = path.join(this.backup, name + '.env');
    try {
      await this.command('docker', ['run', '--rm', '-d', '--name', redis, '-p', '127.0.0.1::6379', this.redisImage]);
      const binding = await this.command('docker', ['port', redis, '6379/tcp']);
      if (!/^127\.0\.0\.1:\d+$/.test(binding)) throw new Error('Probe-Redis nicht isoliert');
      const listener = net.createServer();
      await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
      const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
      const values = await backendEnvironment(this.envFile, this.root, previous.releaseId, '127.0.0.1');
      const database = new URL(values.DATABASE_URL); database.pathname = '/' + this.probe;
      Object.assign(values, { DATABASE_URL: database.href, REDIS_URL: 'redis://' + binding, SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '',
        PORT: String(port), PUBLIC_URL: 'https://rehearsal.invalid', APP_BASE_URL: 'https://rehearsal.invalid',
        ALLIANCE_ASSET_DIR: path.join(this.root, 'data', name) });
      await atomic(file, environmentFile(values));
      await this.command('systemd-run', ['--unit', name, '--collect', '--property=User=' + serviceUser, '--property=Group=' + serviceUser,
        '--property=KillMode=control-group', '--property=NoNewPrivileges=yes', '--property=ProtectSystem=strict',
        '--property=WorkingDirectory=' + previous.checkout, '--property=EnvironmentFile=' + file,
        path.join(previous.checkout, 'node/bin/node'), 'dist/main.js']);
      await this.health(false, { host: '127.0.0.1', port, release: previous.releaseId }); await this.databaseCli('compare', this.probe);
    } finally {
      const cleaning = this.cleaning; this.cleaning = true;
      try {
        await this.command('systemctl', ['stop', name]).catch(async () => {
          const units = await this.command('systemctl', ['list-units', '--all', '--plain', '--no-legend', name + '.service']);
          if (units.includes(name) && await this.command('systemctl', ['show', name, '--property=MainPID', '--value']) !== '0') throw new Error('Probe-Backend konnte nicht beendet werden');
        });
        await this.command('docker', ['rm', '-f', redis]).catch(async () => {
          if (await this.command('docker', ['ps', '-a', '--filter', 'name=^/' + redis + '$', '--format', '{{.ID}}'])) throw new Error('Probe-Redis konnte nicht beendet werden');
        });
        await fs.rm(file, { force: true });
      } finally { this.cleaning = cleaning; }
    }
  }
  async startPreviousDocker(previous) {
    const runner = new DockerDeployment({ root: this.root, checkout: this.checkout, envFile: this.envFile,
      release: previous.releaseId, backend: previous.backendImage, frontend: previous.frontendImage, adapter: this.adapter });
    let overlay;
    if (previous.legacy) overlay = await runner.legacyOverlay(previous);
    else {
      overlay = path.join(previous.checkout, 'rollback-images.yml');
      await atomic(overlay, JSON.stringify({ services: {
        backend: { image: previous.backendImage, environment: { DEPLOYMENT_STATE_DIR: '/app/deployment-state' },
          volumes: [{ type: 'bind', source: this.stateDir, target: '/app/deployment-state', read_only: true }] },
        frontend: { image: previous.frontendImage },
      } }));
    }
    for (const name of ['swuniverse-prod-backend', 'swuniverse-prod-frontend']) {
      const found = await this.command('docker', ['ps', '-a', '--filter', 'name=^/' + name + '$', '--format', '{{.Names}}']);
      if (found) {
        await this.command('docker', ['stop', '-t', '60', name]);
        if ((await this.inspect(name)).State.Running) throw new Error('Vorheriger Anwendungscontainer läuft weiter');
        await this.command('docker', ['rm', name]);
      }
    }
    const configFile = path.join(previous.checkout, 'docker-compose.prod.yml');
    const config = JSON.parse(await fs.readFile(configFile, 'utf8'));
    config.services.backend.container_name = 'swuniverse-prod-backend'; config.services.frontend.container_name = 'swuniverse-prod-frontend';
    for (const key of ['backend', 'frontend']) config.services[key].restart = previous.containers[key].HostConfig.RestartPolicy.Name || 'no';
    await atomic(configFile, JSON.stringify(config));
    await this.command('docker', ['compose', '-p', this.project, '--env-file', this.envFile,
      '-f', configFile, '-f', overlay, 'up', '-d', '--no-deps', '--pull', 'never', 'backend', 'frontend']);
  }
  async restore(backup) {
    this.backup = path.resolve(backup);
    if (path.dirname(this.backup) !== path.join(this.root, 'backups') || await fs.realpath(this.backup) !== this.backup) throw new Error('Sicherung muss im Deployment-Verzeichnis liegen');
    await this.verifyBackup();
    const previous = JSON.parse(await fs.readFile(path.join(this.backup, 'previous.json'), 'utf8'));
    const target = JSON.parse(await fs.readFile(path.join(this.backup, 'target.json'), 'utf8'));
    if (!SHA.test(target.releaseId) || target.checkout !== path.join(this.root, 'releases', target.releaseId)) throw new Error('Ungültiger Zielstand');
    if (previous.runtime === 'host' && (!SHA.test(previous.releaseId) || previous.checkout !== path.join(this.root, 'releases', previous.releaseId))) throw new Error('Ungültiger Rückkehrstand');
    if (previous.runtime === 'docker' && (path.dirname(previous.checkout) !== path.join(this.root, 'releases') || !/^bootstrap-[a-f0-9-]+$/.test(path.basename(previous.checkout)))) throw new Error('Ungültiger Docker-Rückkehrstand');
    this.release = target.releaseId;
    const targetStaging = path.join(this.root, 'releases', '.restore-' + randomUUID());
    this.checkout = targetStaging; this.node = path.join(this.checkout, 'node/bin/node');
    this.bindHost = target.bindHost; this.caddyImage = target.caddyImage; this.dbImage = target.dbImage; this.redisImage = target.redisImage; this.dbVolume = target.dbVolume;
    this.previous = previous;
    await this.extract(path.join(this.backup, 'target-release.tar.gz'), this.checkout); await verifyRelease(this.checkout, target.releaseId);
    this.environment = await backendEnvironment(this.envFile, this.root, this.release, this.bindHost);
    try {
      await this.command('docker', ['image', 'load', '-i', path.join(this.backup, 'images.tar')], { timeout: this.timeouts.database });
      await this.enterMaintenance();
      await this.promoteRestored(targetStaging, target.checkout);
      this.checkout = target.checkout; this.node = path.join(this.checkout, 'node/bin/node');
      await this.phaseStart('restore-probe');
      await this.restoreProbe(); await this.databaseCli('compare', this.probe);
      if (previous.runtime === 'host') {
        const staging = path.join(this.root, 'releases', '.restore-' + randomUUID());
        await this.extract(path.join(this.backup, 'previous-release.tar.gz'), staging);
        await verifyRelease(staging, previous.releaseId);
        await this.promoteRestored(staging, previous.checkout);
        const assets = path.join(this.assetsRoot, previous.assetsId);
        const assetStaging = path.join(this.assetsRoot, '.restore-' + randomUUID());
        await this.extract(path.join(this.backup, 'previous-assets.tar.gz'), assetStaging);
        await verifyAssets(assetStaging, previous);
        await this.promoteRestored(assetStaging, assets);
      } else await this.extract(path.join(this.backup, 'previous-docker.tar.gz'), previous.checkout);
      await this.probePreviousApplication(previous); await this.phaseStart('restore');
      await this.compose(['exec', '-T', 'db', 'pg_dump', '-U', 'swuniverse', '-d', 'swuniverse', '-Fc'],
        { output: path.join(this.backup, 'pre-restore-current.dump'), timeout: this.timeouts.database });
      await this.archive(path.join(this.root, 'data/alliance-assets'), path.join(this.backup, 'pre-restore-uploads.tar.gz'));
      await this.sql('DROP DATABASE "swuniverse" WITH (FORCE)'); await this.sql('CREATE DATABASE "swuniverse" OWNER swuniverse TEMPLATE template0');
      await this.compose(['exec', '-T', 'db', 'pg_restore', '-U', 'swuniverse', '-d', 'swuniverse', '--exit-on-error', '--single-transaction'],
        { inputFile: path.join(this.backup, 'database.dump'), timeout: this.timeouts.database });
      await this.databaseCli('compare');
      const uploads = path.join(this.root, 'data/alliance-assets');
      await fs.rm(uploads, { recursive: true, force: true }); await this.extract(path.join(this.backup, 'uploads.tar.gz'), uploads);
      await this.command('chown', ['-R', serviceUser + ':' + serviceUser, uploads]);
      if (previous.runtime === 'host') {
        await this.switchCurrent(previous); await this.command('systemctl', ['start', service]); await this.health(false, { release: previous.releaseId });
      } else {
        const configFile = path.join(previous.checkout, 'docker-compose.prod.yml');
        const config = JSON.parse(await fs.readFile(configFile, 'utf8'));
        config.services.backend.environment.ALLIANCE_ASSET_DIR = '/app/restored-alliance-assets';
        config.services.backend.volumes.push({ type: 'bind', source: uploads, target: '/app/restored-alliance-assets' });
        await atomic(configFile, JSON.stringify(config)); await this.startPreviousDocker(previous);
        await this.health(previous.legacy, { host: '127.0.0.1', release: previous.releaseId });
      }
      await this.databaseCli('compare'); await this.cleanupProbe(); await this.releaseTraffic(previous);
    } catch (error) { await this.fail().catch(() => {}); throw error; }
  }
}

export async function main() {
  const [action = 'preflight', backup] = process.argv.slice(2);
  const root = process.env.DEPLOYMENT_ROOT || '/opt/swuniverse';
  const deployment = new ProductionDeployment({ root, checkout: process.cwd(), envFile: process.env.DEPLOYMENT_ENV_FILE || path.join(root, 'config/.env.production'),
    release: process.env.RELEASE_ID, project: process.env.COMPOSE_PROJECT_NAME || 'core', timeouts: {
      command: timeout(process.env.DEPLOYMENT_COMMAND_TIMEOUT, 120), database: timeout(process.env.DEPLOYMENT_DATABASE_TIMEOUT, 1800), health: timeout(process.env.DEPLOYMENT_HEALTH_TIMEOUT, 120) } });
  const cancel = () => { deployment.cancelled = true; };
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    if (action === 'preflight') { await deployment.preflight({ readOnly: true }); console.log('Preflight erfolgreich; keine Dienste geändert'); }
    else if (action === 'deploy') console.log('Sicherung: ' + await deployment.deploy());
    else if (action === 'restore' && backup) {
      const target = JSON.parse(await fs.readFile(path.join(backup, 'target.json'), 'utf8'));
      if (target.runtime === 'host') await deployment.restore(backup);
      else {
        const docker = new DockerDeployment({ root, checkout: target.checkout, envFile: deployment.envFile, adapter: deployment.adapter });
        docker.backup = path.resolve(backup);
        await docker.verifyBackup();
        await atomic(path.join(deployment.stateDir, 'maintenance'), 'v1-restore\n');
        await deployment.command('systemctl', ['stop', service]); await docker.restore(backup); await deployment.command('systemctl', ['disable', service]);
      }
    } else throw new Error('Aufruf: deploy-remote.sh [preflight | deploy | restore <sicherungsverzeichnis>]');
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('Deployment fehlgeschlagen: ' + error.message); process.exitCode = 1; });
}
