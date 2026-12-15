import { ExplicitShipValues20261226090000 } from '../migrations/20261226090000-explicit-ship-values';
import { DataSource, QueryRunner } from 'typeorm';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { ClassOwnedShipRumps20261225090000 } from '../migrations/20261225090000-class-owned-ship-rumps';
import { createIntegrationDataSource } from '../../testing/integration/data-source';
import { ShipBuildingGameData20261221090000 } from '../migrations/20261221090000-ship-building-game-data';
import { createUser } from '../../testing/integration/database';

// Runs down and up on the seeded integration database inside a transaction that is rolled back afterwards.
describe('ShipBuildingGameData20261221090000 (PostgreSQL)', () => {
  let source: DataSource;
  let container: StartedPostgreSqlContainer;
  let runner: QueryRunner;
  const migration = new ShipBuildingGameData20261221090000();

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    source = createIntegrationDataSource(container.getConnectionUri());
    const directory = join(__dirname, '../migrations');
    source.setOptions({
      migrations: readdirSync(directory)
        .filter(
          (file) =>
            /^\d+-.+\.ts$/.test(file) &&
            !/\.(?:spec|test)\.ts$/.test(file) &&
            file < '20261225090000',
        )
        .map((file) => join(directory, file)),
    });
    await source.initialize();
    await source.runMigrations({ transaction: 'each' });
  }, 120_000);
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.startTransaction();
    await migration.down(runner);
  });
  afterEach(async () => {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
  });
  afterAll(async () => {
    try {
      if (source?.isInitialized) await source.destroy();
    } finally {
      await container?.stop();
    }
  });

  const classRow = async (key: string) =>
    (
      await runner.query(`SELECT * FROM "ship_class_defs" WHERE "key" = $1`, [
        key,
      ])
    )[0];
  const insertClass = async (key: string, category = 'CORVETTE') =>
    (
      await runner.query(
        `INSERT INTO "ship_class_defs" ("key", "name", "category", "role") VALUES ($1, $1, $2, 'STANDARD') RETURNING "id"`,
        [key, category],
      )
    )[0].id as number;
  const insertShip = async (shipClassId: number, crewMax: number) => {
    const user = await createUser(source);
    const layer = await runner.manager
      .getRepository('Layer')
      .save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await runner.manager
      .getRepository('GalaxyFieldType')
      .findOneByOrFail({});
    const field = await runner.manager
      .getRepository('GalaxyField')
      .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const location = await runner.manager
      .getRepository('SpaceLocation')
      .findOneByOrFail({ galaxyFieldId: field.id });
    const [{ id }] = await runner.query(
      `INSERT INTO "spacecraft" ("name", "userId", "shipClassId", "locationId", "runtimeSystems", "crewMax")
       VALUES ('Altschiff', $1, $2, $3, '{}', $4) RETURNING "id"`,
      [user.id, shipClassId, location.id, crewMax],
    );
    return id as number;
  };

  it('keeps class ids and the crew limits of existing ships', async () => {
    const before = await classRow('REBEL_FRIGATE_CR90');
    const ship = await insertShip(before.id, 77);

    await migration.up(runner);

    const after = await classRow('REBEL_FRIGATE_CR90');
    expect(after).toMatchObject({
      id: before.id,
      crewMin: before.crewMin,
      crewMax: before.crewMax,
    });
    expect(
      (
        await runner.query(
          `SELECT "shipClassId", "crewMax" FROM "spacecraft" WHERE "id" = $1`,
          [ship],
        )
      )[0],
    ).toEqual({ shipClassId: before.id, crewMax: 77 });
  });

  it('renames a legacy key onto the existing row, so its ships follow', async () => {
    await runner.query(
      `DELETE FROM "ship_class_defs" WHERE "key" = 'REBEL_DESTROYER_MC40A'`,
    );
    const legacy = await insertClass(
      'REBEL_DESTROYER_DREADNOUGHT',
      'DESTROYER',
    );
    const ship = await insertShip(legacy, 35);

    await migration.up(runner);

    expect(await classRow('REBEL_DESTROYER_DREADNOUGHT')).toBeUndefined();
    expect(await classRow('REBEL_DESTROYER_MC40A')).toMatchObject({
      id: legacy,
      name: 'MC-40a Leichter Kreuzer',
    });
    expect(
      (
        await runner.query(
          `SELECT "shipClassId" FROM "spacecraft" WHERE "id" = $1`,
          [ship],
        )
      )[0].shipClassId,
    ).toBe(legacy);
  });

  it('retires classes outside the game data and sets the anomaly masses', async () => {
    await insertClass('LEGACY_UNKNOWN');
    await runner.query(`UPDATE "ship_class_defs" SET "anomalyMass" = NULL`);

    await migration.up(runner);

    expect(await classRow('LEGACY_UNKNOWN')).toMatchObject({
      isNpc: true,
      starterAllowed: false,
      anomalyMass: null,
      sortOrder: null,
    });
    expect(await classRow('REBEL_FIGHTER_X_WING')).toMatchObject({
      anomalyMass: 10,
      isNpc: false,
    });
    expect(await classRow('EMPIRE_DEPOT_LARGE')).toMatchObject({
      anomalyMass: 19_100_000,
    });
    expect(await classRow('REBEL_SENSOR')).toMatchObject({
      anomalyMass: 150_000,
    });
  });
  it('uses the existing rump values and keeps ship IDs while splitting shared rumps', async () => {
    await migration.up(runner);
    const x = await classRow('REBEL_FIGHTER_X_WING');
    const ship = await insertShip(x.id, 12);
    await runner.query(
      'UPDATE ship_rumps SET "epsCost" = 123 WHERE "stuRumpId" = 1201',
    );
    await new ClassOwnedShipRumps20261225090000().up(runner);
    expect(
      await runner.query(
        'SELECT id,"crewMax","shipClassId" FROM spacecraft WHERE id=$1',
        [ship],
      ),
    ).toEqual([{ id: ship, crewMax: 12, shipClassId: x.id }]);
    expect(
      await runner.query(`SELECT "shipClassKey","epsCost" FROM ship_rumps
      WHERE "shipClassKey" IN ('REBEL_FIGHTER_X_WING','REBEL_FIGHTER_B_WING') ORDER BY 1`),
    ).toEqual([
      { shipClassKey: 'REBEL_FIGHTER_B_WING', epsCost: 123 },
      { shipClassKey: 'REBEL_FIGHTER_X_WING', epsCost: 123 },
    ]);
    await runner.query('SAVEPOINT before_explicit_values');
    await runner.query('UPDATE ship_class_defs SET "crewMax"=5 WHERE id=$1', [
      x.id,
    ]);
    await expect(
      new ExplicitShipValues20261226090000().up(runner),
    ).rejects.toThrow('Crew values disagree for REBEL_FIGHTER_X_WING');
    await runner.query('ROLLBACK TO SAVEPOINT before_explicit_values');
    await new ExplicitShipValues20261226090000().up(runner);
    expect(
      await runner.query(
        'SELECT id,"crewMax","shipClassId" FROM spacecraft WHERE id=$1',
        [ship],
      ),
    ).toEqual([{ id: ship, crewMax: 12, shipClassId: x.id }]);
    expect(
      await runner.query(
        `SELECT "crewMin","crewMax" FROM ship_class_defs WHERE id=$1`,
        [x.id],
      ),
    ).toEqual([{ crewMin: 1, crewMax: 2 }]);
  });

  it('rejects a missing class before removing the legacy rump schema', async () => {
    await migration.up(runner);
    await runner.query('CREATE TABLE bad_rump_refs ("shipClassId" int)');
    await runner.query('INSERT INTO bad_rump_refs VALUES (-1)');
    await runner.query('SAVEPOINT before_rump_switch');
    await expect(
      new ClassOwnedShipRumps20261225090000().up(runner),
    ).rejects.toThrow('bad_rump_refs.shipClassId');
    await runner.query('ROLLBACK TO SAVEPOINT before_rump_switch');
    expect(
      (
        await runner.query(
          'SELECT count(*) FROM ship_rumps WHERE "stuRumpId"=1201',
        )
      )[0].count,
    ).toBe('1');
  });

  it('restores the original shared IDs from a PostgreSQL backup', async () => {
    await runner.rollbackTransaction();
    const backup = await container.exec([
      'sh',
      '-ec',
      'pg_dump -U "$1" -d "$2" -Fc -f /tmp/pre-rump.dump && createdb -U "$1" restored_rumps && pg_restore -U "$1" -d restored_rumps /tmp/pre-rump.dump',
      'backup',
      container.getUsername(),
      container.getDatabase(),
    ]);
    expect(backup).toMatchObject({ exitCode: 0 });
    const check = await container.exec([
      'psql',
      '-U',
      container.getUsername(),
      '-d',
      'restored_rumps',
      '-Atc',
      `SELECT "stuRumpId" FROM ship_class_defs WHERE key IN
         ('REBEL_FIGHTER_X_WING','REBEL_FIGHTER_B_WING') ORDER BY key`,
    ]);
    expect(check).toMatchObject({ exitCode: 0, output: '1201\n1201\n' });
  });
});
