import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { systemdUnit, serviceUser } from './host-config.mjs';
import { verifyRelease } from './release-files.mjs';

function run(command, args, { optional = false } = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (!optional && result.status !== 0) throw new Error(command + ' fehlgeschlagen');
  return result;
}
export async function installHost(root) {
  if (run('id', ['-u']).stdout.trim() !== '0') throw new Error('Host-Einrichtung als root ausführen');
  await verifyRelease(process.cwd());
  if (run('uname', ['-s']).stdout.trim() !== 'Linux' || run('uname', ['-m']).stdout.trim() !== 'x86_64') throw new Error('Linux x86_64 erforderlich');
  if (run('getent', ['passwd', serviceUser], { optional: true }).status !== 0) run('useradd', ['--system', '--user-group', '--home-dir', root + '/data', '--shell', '/usr/sbin/nologin', serviceUser]);
  if (run('id', ['-u', serviceUser]).stdout.trim() === '0' || run('id', ['-Gn', serviceUser]).stdout.split(/\s+/).includes('docker')) throw new Error('Backend-Benutzer darf keine Root-/Docker-Rechte besitzen');
  for (const directory of [root, root + '/releases', root + '/state', root + '/data']) {
    await fs.mkdir(directory, { recursive: true, mode: 0o750 });
    run('chown', ['root:' + serviceUser, directory]); await fs.chmod(directory, 0o750);
  }
  for (const name of ['config', 'backups', 'proxy', 'static-assets']) await fs.mkdir(path.join(root, name), { recursive: true, mode: 0o700 });
  const env = path.join(root, 'config/.env.production');
  try { await fs.access(env); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.copyFile(path.join(root, 'core/.env.production'), env, fs.constants.COPYFILE_EXCL);
  }
  await fs.chmod(env, 0o600);
  const unit = '/etc/systemd/system/swuniverse-backend.service';
  const text = systemdUnit(root);
  let old = '';
  try { old = await fs.readFile(unit, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (old !== text) {
    const pid = run('systemctl', ['show', 'swuniverse-backend.service', '--property=MainPID', '--value'], { optional: true });
    if (pid.status === 0 && pid.stdout.trim() !== '0') throw new Error('Laufende systemd-Unit zuerst im Wartungsablauf aktualisieren');
    const temporary = unit + '.swu-new';
    await fs.writeFile(temporary, text, { mode: 0o644 }); await fs.rename(temporary, unit);
    run('systemctl', ['daemon-reload']);
  }
  console.log('Host vorbereitet; Backend und Docker-Dienste wurden nicht gestartet oder neu gestartet');
}
if (process.argv[1]?.endsWith('/install-host.mjs')) installHost(process.env.DEPLOYMENT_ROOT || '/opt/swuniverse').catch(error => {
  console.error(error.message); process.exitCode = 1;
});
