import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { DataSource } from 'typeorm';
import * as yaml from 'js-yaml';
import { createIntegrationDataSource } from './data-source';
import { captureGameDataSnapshot, readGameDataSnapshot } from '../../modules/game-data/game-data-snapshot';

const root = resolve(__dirname,'../../../../..');
describe('Real catalog CLI entry points', () => {
  let db: DataSource, directory: string;
  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(),'swu-catalog-cli-'));
    db = await createIntegrationDataSource(process.env.INTEGRATION_DATABASE_URL!).initialize();
    await db.runMigrations({transaction:'each'});
  },180000);
  afterAll(async () => {
    await db?.destroy();
    if(directory) rmSync(directory,{recursive:true,force:true});
  });
  // ts-node 10.9 ruft new fs.Stats() auf (DEP0180 ab Node 24); entfernen, wenn ts-node ersetzt ist.
  const cli = (args: string[], nodeEnv = 'test') => spawnSync(process.execPath,
    ['--disable-warning=DEP0180','--require','ts-node/register','--require','tsconfig-paths/register','apps/backend/src/database/game-data-cli.ts',...args],
    {cwd:root,encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024,env:{...process.env,NODE_ENV:nodeEnv,DATABASE_URL:process.env.INTEGRATION_DATABASE_URL, GAME_DATA_PATH:join(directory,'missing-yaml'),TS_NODE_PROJECT:'apps/backend/tsconfig.app.json',TS_NODE_COMPILER_OPTIONS:'{"moduleResolution":"node10","module":"commonjs","customConditions":null}'}});
  it('captures, archives and seeds JSON independently of any YAML input', async () => {
    const snapshotFile = join(directory,'snapshot/catalog.json');
    const captured = cli(['snapshot','--output='+snapshotFile]);
    expect(captured.stderr).toBe(''); expect(captured.status).toBe(0);
    const snapshot = readGameDataSnapshot(snapshotFile);
    expect(snapshot).toEqual(await captureGameDataSnapshot(db.manager));
    const archive = join(directory,'archive');
    const exported = cli(['export','--domain=surfaces','--output-dir='+archive]);
    expect(exported.stderr).toBe(''); expect(exported.status).toBe(0);
    expect(yaml.load(readFileSync(join(archive,'catalog/surfaces.yaml'),'utf8'))).toEqual({generatedFrom:'swu-db-export',...snapshot.domains.surfaces});
    writeFileSync(join(archive,'catalog/surfaces.yaml'),'invalid YAML is deliberately never imported: [');
    const seeded = cli(['seed','--snapshot='+snapshotFile]);
    expect(seeded.stderr).toBe(''); expect(seeded.status).toBe(0);
    expect(await captureGameDataSnapshot(db.manager)).toEqual(snapshot);
  },180000);
  it('rejects production seed at the actual entry point', () => {
    const result = cli(['seed','--snapshot='+join(directory,'not-read.json')],'production');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ausschließlich für Entwicklung und CI');
    expect(result.stderr).not.toContain('ENOENT');
  },120000);
});
