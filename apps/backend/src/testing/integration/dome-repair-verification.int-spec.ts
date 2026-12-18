import { DataSource } from 'typeorm';
import { connectIntegrationDatabase } from './database';
import { captureDeploymentState, compareDeploymentState } from '../../database/deployment-verification';
import { ClearDomesOffDomeTerrain20270105090000 } from '../../database/migrations/20270105090000-clear-domes-off-dome-terrain';

/** The deployment rehearsal accepts the dome repair and still catches every other field change. */
describe('dome repair in the deployment state check', () => {
  let db: DataSource;
  let scoped: DataSource;
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    await db.query('CREATE SCHEMA IF NOT EXISTS dome_check');
    scoped = await new DataSource({
      type: 'postgres',
      url: process.env.INTEGRATION_DATABASE_URL,
      extra: { options: '-c search_path=dome_check' },
    }).initialize();
  });
  afterAll(async () => {
    await scoped?.destroy();
    await db?.query('DROP SCHEMA IF EXISTS dome_check CASCADE');
    await db?.destroy();
  });
  beforeEach(async () => {
    await db.query('DROP SCHEMA IF EXISTS dome_check CASCADE; CREATE SCHEMA dome_check');
    await db.query(`CREATE TABLE dome_check.colony_fields(
      id integer PRIMARY KEY, "terrainTileId" varchar(32), "hasDome" boolean NOT NULL, "domeFinishesAt" timestamp, "buildingId" integer, "integrity" integer);
      INSERT INTO dome_check.colony_fields VALUES
        (1,'G101',true,NULL,NULL,100), (2,NULL,false,'2030-01-01',NULL,100), (3,'G612',true,NULL,NULL,100)`);
  });
  const capture = async () => ({ colony_fields: (await captureDeploymentState(scoped)).colony_fields });
  const migrate = async () => {
    const runner = scoped.createQueryRunner();
    try {
      await new ClearDomesOffDomeTerrain20270105090000().up(runner);
    } finally {
      await runner.release();
    }
  };

  it('accepts domes cleared off dome terrain', async () => {
    const before = await capture();
    await migrate();
    const after = await capture();

    expect(await scoped.query('SELECT id, "hasDome", "domeFinishesAt" FROM colony_fields ORDER BY id')).toEqual([
      { id: 1, hasDome: false, domeFinishesAt: null },
      { id: 2, hasDome: false, domeFinishesAt: null },
      { id: 3, hasDome: true, domeFinishesAt: null },
    ]);
    expect(() => compareDeploymentState(before, after)).not.toThrow();
  });

  it('still reports a changed dome on dome terrain and other field changes', async () => {
    const before = await capture();
    await db.query('UPDATE dome_check.colony_fields SET "hasDome"=false WHERE id=3');
    const domeRemoved = await capture();
    expect(() => compareDeploymentState(before, domeRemoved)).toThrow('colony_fields');

    await db.query('UPDATE dome_check.colony_fields SET "hasDome"=true WHERE id=3');
    await db.query('UPDATE dome_check.colony_fields SET integrity=90 WHERE id=1');
    const damaged = await capture();
    expect(() => compareDeploymentState(before, damaged)).toThrow('colony_fields');
  });
});
