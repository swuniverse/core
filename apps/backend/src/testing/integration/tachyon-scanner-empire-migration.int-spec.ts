import { createHash } from 'node:crypto';
import { Faction } from '@swuniverse/shared';
import { DataSource, type QueryRunner } from 'typeorm';
import { RemoveTachyonScannerFromEmpire1796378400000 } from '../../database/migrations/20261204100000-remove-tachyon-scanner-from-empire';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createUser, factionId } from './database';
import { createIntegrationDataSource } from './data-source';

const SCANNER = 19003;
const SIGNATURE = (shipClassId: number, selections: { slotId: string; commodityId: number }[]) =>
  createHash('sha256')
    .update(JSON.stringify({ shipClassId, moduleSelections: [...selections].sort((a, b) => a.slotId.localeCompare(b.slotId)) }))
    .digest('hex');

describe('Gravitationswellenscanner migration for imperial players (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let container: StartedPostgreSqlContainer;
  const migration = new RemoveTachyonScannerFromEmpire1796378400000();

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').withTmpFs({ '/var/lib/postgresql/data': 'rw' }).start();
    source = await createIntegrationDataSource(container.getConnectionUri()).initialize();
    // The historical migration consumes old commodity IDs, before M29.
    source.migrations.splice(0, source.migrations.length, ...source.migrations.filter(migration => Number((migration.name ?? migration.constructor.name).slice(-13)) <= Date.UTC(2026, 11, 28, 9)));
    await source.runMigrations({ transaction: 'each' });
    for (const key of [Faction.REBEL_ALLIANCE, Faction.GALACTIC_EMPIRE])
      await source.getRepository('FactionEntity').save({ key, name: key, colorPrimary: '#ffffff', colorSecondary: '#000000' });
  }, 180000);
  beforeEach(async () => {
    await source.query('TRUNCATE users, spacecraft, colony_ship_buildplans, admin_ship_buildplans RESTART IDENTITY CASCADE');
    runner = source.createQueryRunner();
  });
  afterEach(async () => runner.release());
  afterAll(async () => { await source?.destroy(); await container?.stop(); });

  async function shipClass(key: string, faction: Faction) {
    return source.getRepository('ShipClassDef').save({
      key, name: key, category: 'SHIP', role: 'SHIP', factionId: await factionId(source, faction),
    });
  }

  async function location() {
    const layer = await source.getRepository('Layer').save({ name: 'Migration', width: 1, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    return source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id });
  }

  async function ship(userId: number, classId: number, locationId: number, runtimeSystems: object, modules: string[]) {
    const saved = await source.getRepository('Spacecraft').save({ name: `ship-${userId}`, userId, shipClassId: classId, locationId, energy: 10, runtimeSystems });
    for (const moduleType of modules) {
      await source.getRepository('SpacecraftModule').save({ spacecraftId: saved.id, moduleType, category: 'SPECIAL' });
    }
    return saved;
  }

  async function colony(userId: number, name: string) {
    return source.getRepository('Colony').save({ name, userId, colonyClassId: 1 });
  }

  it('moves each removed scanner to the oldest colony and strips imperial ships; rebels are untouched', async () => {
    const empire = await shipClass('EMPIRE_TEST', Faction.GALACTIC_EMPIRE);
    const rebel = await shipClass('REBEL_TEST', Faction.REBEL_ALLIANCE);
    const loc = await location();
    const imperial = await createUser(source, { faction: Faction.GALACTIC_EMPIRE });
    const rebelUser = await createUser(source, { faction: Faction.REBEL_ALLIANCE });
    const homeColony = await colony(imperial.id, 'Alt');
    await colony(imperial.id, 'Neu');
    const withoutColony = await createUser(source, { faction: Faction.GALACTIC_EMPIRE });

    const scannerState = { TACHYON_SCANNER: { active: true, integrity: 90 }, SHIELDS: { active: true, integrity: 80 } };
    const first = await ship(imperial.id, empire.id, loc.id, scannerState, ['Gravitationswellenscanner', 'Schildgenerator']);
    await ship(imperial.id, empire.id, loc.id, scannerState, ['Gravitationswellenscanner']);
    const orphan = await ship(withoutColony.id, empire.id, loc.id, scannerState, ['Gravitationswellenscanner']);
    const rebelShip = await ship(rebelUser.id, rebel.id, loc.id, scannerState, ['Gravitationswellenscanner']);

    await migration.up(runner);

    expect(await source.query(`SELECT "amount" FROM "colony_storage" WHERE "colonyId" = $1 AND "commodityId" = $2`, [homeColony.id, SCANNER])).toEqual([{ amount: 2 }]);
    expect(await source.query(`SELECT COUNT(*)::int AS n FROM "colony_storage" WHERE "commodityId" = $1`, [SCANNER])).toEqual([{ n: 1 }]);
    const remaining = await source.query(`SELECT "spacecraftId", "moduleType" FROM "spacecraft_modules" ORDER BY "id"`);
    expect(remaining).toEqual([
      { spacecraftId: first.id, moduleType: 'Schildgenerator' },
      { spacecraftId: rebelShip.id, moduleType: 'Gravitationswellenscanner' },
    ]);
    const states = await source.query(`SELECT "id", "runtimeSystems" FROM "spacecraft" ORDER BY "id"`);
    const byId = Object.fromEntries(states.map((row: { id: number; runtimeSystems: object }) => [row.id, row.runtimeSystems]));
    expect(byId[first.id]).toEqual({ SHIELDS: { active: true, integrity: 80 } });
    expect(byId[orphan.id]).toEqual({ SHIELDS: { active: true, integrity: 80 } });
    expect(byId[rebelShip.id]).toEqual(scannerState);
  });

  it('strips the scanner from imperial buildplans and recomputes their signature', async () => {
    const empire = await shipClass('EMPIRE_PLAN', Faction.GALACTIC_EMPIRE);
    const rebel = await shipClass('REBEL_PLAN', Faction.REBEL_ALLIANCE);
    const imperial = await createUser(source, { faction: Faction.GALACTIC_EMPIRE });
    const rebelUser = await createUser(source, { faction: Faction.REBEL_ALLIANCE });
    const withScanner = [{ slotId: 'special-1', commodityId: SCANNER }, { slotId: 'weapon-1', commodityId: 5 }];
    const rebelSelections = [...withScanner];
    const plan = (userId: number, shipClassId: number, name: string, selections: typeof withScanner) => source.getRepository('ColonyShipBuildplan').save({
      userId, shipClassId, name, signature: SIGNATURE(shipClassId, selections), moduleSelections: selections,
      moduleTypes: selections.map(() => 'X'), moduleCommodityIds: selections.map((s) => s.commodityId),
    });
    const imperialPlan = await plan(imperial.id, empire.id, 'Mit Scanner', withScanner);
    const rebelPlan = await plan(rebelUser.id, rebel.id, 'Rebell', rebelSelections);

    await migration.up(runner);

    const [after] = await source.query(`SELECT * FROM "colony_ship_buildplans" WHERE "id" = $1`, [imperialPlan.id]);
    expect(after.moduleSelections).toEqual([{ slotId: 'weapon-1', commodityId: 5 }]);
    expect(after.moduleCommodityIds).toEqual([5]);
    expect(after.signature).toBe(SIGNATURE(empire.id, [{ slotId: 'weapon-1', commodityId: 5 }]));
    const [rebelAfter] = await source.query(`SELECT * FROM "colony_ship_buildplans" WHERE "id" = $1`, [rebelPlan.id]);
    expect(rebelAfter.moduleSelections).toEqual(rebelSelections);
    expect(rebelAfter.signature).toBe(SIGNATURE(rebel.id, rebelSelections));
  });

  it('repoints ships and queues to an existing identical plan instead of violating the signature index', async () => {
    const empire = await shipClass('EMPIRE_DUP', Faction.GALACTIC_EMPIRE);
    const imperial = await createUser(source, { faction: Faction.GALACTIC_EMPIRE });
    const stripped = [{ slotId: 'weapon-1', commodityId: 5 }];
    const existing = await source.getRepository('ColonyShipBuildplan').save({
      userId: imperial.id, shipClassId: empire.id, name: 'Ohne', signature: SIGNATURE(empire.id, stripped),
      moduleSelections: stripped, moduleTypes: [], moduleCommodityIds: [5],
    });
    const duplicate = await source.getRepository('ColonyShipBuildplan').save({
      userId: imperial.id, shipClassId: empire.id, name: 'Mit', signature: SIGNATURE(empire.id, [...stripped, { slotId: 'special-1', commodityId: SCANNER }]),
      moduleSelections: [...stripped, { slotId: 'special-1', commodityId: SCANNER }], moduleTypes: [], moduleCommodityIds: [5, SCANNER],
    });
    const loc = await location();
    const built = await ship(imperial.id, empire.id, loc.id, {}, []);
    await source.query(`UPDATE "spacecraft" SET "buildPlanId" = $1 WHERE "id" = $2`, [duplicate.id, built.id]);

    await migration.up(runner);

    expect(await source.query(`SELECT "id" FROM "colony_ship_buildplans" WHERE "userId" = $1`, [imperial.id])).toEqual([{ id: existing.id }]);
    expect(await source.query(`SELECT "buildPlanId" FROM "spacecraft" WHERE "id" = $1`, [built.id])).toEqual([{ buildPlanId: existing.id }]);
  });

  it('removes the scanner from admin plans of empire classes only', async () => {
    const empire = await shipClass('EMPIRE_ADMIN', Faction.GALACTIC_EMPIRE);
    const rebel = await shipClass('REBEL_ADMIN', Faction.REBEL_ALLIANCE);
    const selections = [{ slotId: 'special-1', commodityId: SCANNER }, { slotId: 'weapon-1', commodityId: 5 }];
    await source.getRepository('AdminShipBuildplan').save([
      { name: 'Standard Empire', shipClassId: empire.id, moduleSelections: selections },
      { name: 'Standard Rebell', shipClassId: rebel.id, moduleSelections: selections },
    ]);

    await migration.up(runner);

    const rows = await source.query(`SELECT "name", "moduleSelections" FROM "admin_ship_buildplans"
      WHERE "shipClassId" = ANY($1) ORDER BY "name"`, [[empire.id,rebel.id]]);
    expect(rows).toEqual([
      { name: 'Standard Empire', moduleSelections: [{ slotId: 'weapon-1', commodityId: 5 }] },
      { name: 'Standard Rebell', moduleSelections: selections },
    ]);
  });
});
