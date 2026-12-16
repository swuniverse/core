import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { createIntegrationDataSource } from './data-source';
import { createUser } from './database';
import { Colony } from '../../modules/colony/entities/colony.entity';
import { ColonyField } from '../../modules/colony/entities/colony-field.entity';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { GameDataService } from '../../modules/game-data/game-data.service';
import {
  captureGameDataSnapshot,
  importGameDataSnapshot,
} from '../../modules/game-data/game-data-snapshot';
import { catalogIds } from '../../modules/game-data/testing/real-game-data';
import { captureDeploymentState, compareDeploymentState, deploymentStateHash, verifyDeploymentCatalog } from '../../database/deployment-verification';

/** Disposable PostgreSQL only: historical upgrade, real dump and independent restore. */
describe('Catalog upgrade and backup rehearsal', () => {
  let container: StartedPostgreSqlContainer,
    db: DataSource,
    restored: DataSource;
  afterAll(async () => {
    if (restored?.isInitialized) await restored.destroy();
    if (db?.isInitialized) await db.destroy();
    await container?.stop();
  });
  it('preserves state and stored admin values through upgrade, dump, restore and DB-only startup', async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('catalog_upgrade')
      .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
      .start();
    db = createIntegrationDataSource(container.getConnectionUri());
    await db.initialize();
    db.migrations.splice(
      0,
      db.migrations.length,
      ...db.migrations.filter(
        (migration) =>
          Number((migration.name ?? migration.constructor.name).slice(-13)) <=
          Date.UTC(2026, 11, 28, 9),
      ),
    );
    await db.runMigrations({ transaction: 'each' });
    const faction = await db.getRepository(FactionEntity).save(
      db.getRepository(FactionEntity).create({
        key: 'REBEL_ALLIANCE',
        name: 'Upgrade Rebels',
        colorPrimary: '#112233',
        colorSecondary: '#abcdef',
        startResearchTechId: 1001,
        startBuildingId: 82010100,
      }),
    );
    await db.query(
      'INSERT INTO faction_modifiers("factionId","researchMultiplier") VALUES($1,1.75)',
      [faction.id],
    );
    const user = await createUser(db, {
      faction: 'REBEL_ALLIANCE' as never,
      factionId: faction.id,
    });
    const layer = await db
      .getRepository('Layer')
      .save({ name: 'Converted body', width: 1, height: 1 });
    const system = await db.getRepository('StarSystem').save({
      name: 'Converted body',
      cx: 1,
      cy: 1,
      layerId: layer.id,
      systemTypeId: 1,
    });
    const body = await db.getRepository('CelestialObject').save({
      systemId: system.id,
      objectType: 1,
      posX: 1,
      posY: 1,
      classId: 90010,
      originalClassId: 201,
      swuRotation: 'rotating',
      swuRing: false,
    });
    const retiredIds = [434901, 434011, 459101, 442111, 454011];
    for (const techId of retiredIds)
      await db.query(
        `INSERT INTO research("userId","techId",status,progress,"spentPoints","remainingPoints") VALUES($1,$2,'COMPLETED',30,30,0)`,
        [user.id, techId],
      );
    await db.query(
      `INSERT INTO research("userId","techId",status,progress,"spentPoints","remainingPoints") VALUES($1,10003001,'IN_PROGRESS',11,11,29)`,
      [user.id],
    );
    const retiredRecords = await db.query(
      'SELECT to_jsonb(r) AS record FROM research r WHERE "techId"=ANY($1::int[]) ORDER BY id',
      [retiredIds],
    );
    const legacyClass = await db.getRepository('ShipClassDef').save({
      key: 'RETIRED_REHEARSAL',
      name: 'Retired research ship',
      category: 'SHIP',
      role: 'SCOUT',
      unlockTechId: 434901,
      sortOrder: null,
      hullBase: 150,
      isNpc: true,
    });
    const legacyClassRecord = await db.query(
      'SELECT to_jsonb(c) AS record FROM ship_class_defs c WHERE id=$1',
      [legacyClass.id],
    );
    const fieldType = await db
      .getRepository('GalaxyFieldType')
      .findOneByOrFail({});
    const galaxyField = await db
      .getRepository('GalaxyField')
      .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const location = await db
      .getRepository('SpaceLocation')
      .findOneByOrFail({ galaxyFieldId: galaxyField.id });
    const legacyShip = await db.getRepository('Spacecraft').save({
      name: 'Retired-class ship',
      userId: user.id,
      locationId: location.id,
      shipClassId: legacyClass.id,
      hull: 132,
      hullMax: 150,
      crew: 7,
      crewMax: 10,
      energy: 6,
    });
    const colony = await db.getRepository(Colony).save(
      db.getRepository(Colony).create({
        name: 'Upgrade fixture',
        userId: user.id,
        colonyClassId: 90010,
        celestialObjectId: body.id,
      }),
    );
    const field = await db.getRepository(ColonyField).save(
      db.getRepository(ColonyField).create({
        colonyId: colony.id,
        fieldIndex: 0,
        fieldType: 101,
        terrainTileId: '11101',
        buildingId: 82010100,
        isBuilding: true,
        buildProgress: 37,
        isActive: false,
        integrity: 41,
        maxIntegrity: 100,
      }),
    );
    await db.query(
      'UPDATE faction_modifiers SET "researchMultiplier"=1.75 WHERE "factionId"=$1',
      [faction.id],
    );
    await db.query(
      'UPDATE ship_class_defs SET "crewMin"=1,"crewMax"=5 WHERE key=$1',
      ['REBEL_FIGHTER_X_WING'],
    );
    await db.query('INSERT INTO colony_storage("colonyId","commodityId",amount) VALUES($1,2,125)', [colony.id]);
    const [fabrication] = await db.query('SELECT "itemKey","queueType" FROM fabrication_items ORDER BY "itemKey" LIMIT 1');
    await db.query('INSERT INTO colony_fabrication_queue("colonyId","userId","queueType","itemKey",amount,"buildingFunctionId","finishesAt",status) VALUES($1,$2,$3,$4,3,$5,now()+interval \'1 hour\',\'QUEUED\')',
      [colony.id, user.id, fabrication.queueType, fabrication.itemKey, Number(Object.keys(catalogIds.buildingFunction.map)[0])]);
    for (const status of ['COMPLETED', 'COMPLETED', 'IN_PROGRESS']) {
      const obsoleteUser = await createUser(db, { faction: 'GALACTIC_EMPIRE' as never });
      const progress = status === 'COMPLETED' ? 30 : 0;
      await db.query(
        'INSERT INTO research("userId","techId",status,progress,"spentPoints","remainingPoints") VALUES($1,434003,$2,$3,$3,$4)',
        [obsoleteUser.id, status, progress, 30 - progress],
      );
    }
    expect(await db.query('SELECT count(*)::int AS count FROM research WHERE "techId"=434003')).toEqual([{ count: 3 }]);
    const beforeDeployment = await captureDeploymentState(db);
    await db.destroy();
    db = await createIntegrationDataSource(
      container.getConnectionUri(),
    ).initialize();
    await db.runMigrations({ transaction: 'each' });
    compareDeploymentState(beforeDeployment, await captureDeploymentState(db));
    await verifyDeploymentCatalog(db);
    expect(await db.query('SELECT * FROM research WHERE "techId"=434003')).toEqual([]);
    expect(await db.query("SELECT record FROM retired_research_records WHERE (record->>'techId')::int=434003")).toEqual([]);
    expect(
      (await db.getRepository(Colony).findOneByOrFail({ id: colony.id }))
        .colonyClassId,
    ).toBe(catalogIds.colonyClass.map[201]);
    expect(
      await db
        .getRepository('CelestialObject')
        .findOneByOrFail({ id: body.id }),
    ).toMatchObject({
      classId: 90010,
      originalClassId: catalogIds.colonyClass.map[201],
    });
    expect(
      await db.query('SELECT record FROM retired_research_records ORDER BY id'),
    ).toEqual(retiredRecords);
    expect(
      await db.query(
        'SELECT record FROM retired_ship_class_research WHERE "shipClassId"=$1',
        [legacyClass.id],
      ),
    ).toEqual(legacyClassRecord);
    expect(
      await db
        .getRepository('ShipClassDef')
        .findOneByOrFail({ id: legacyClass.id }),
    ).toMatchObject({ unlockTechId: null, hullBase: 150 });
    expect(
      await db
        .getRepository('Spacecraft')
        .findOneByOrFail({ id: legacyShip.id }),
    ).toMatchObject({
      shipClassId: legacyClass.id,
      hull: 132,
      hullMax: 150,
      crew: 7,
      crewMax: 10,
      energy: 6,
    });
    const activeResearch = [
      {
        techId: catalogIds.technology.map['REBEL_ALLIANCE/10003001'],
        progress: 11,
        spentPoints: 11,
        remainingPoints: 29,
      },
    ];
    expect(
      await db.query(
        'SELECT "techId",progress,"spentPoints","remainingPoints" FROM research WHERE "userId"=$1',
        [user.id],
      ),
    ).toEqual(activeResearch);
    const expected = {
      id: field.id,
      colonyId: colony.id,
      fieldType: catalogIds.surface.map[101],
      terrainTileId: String(catalogIds.surface.map[11101]),
      buildingId: catalogIds.building.map[82010100],
      isBuilding: true,
      buildProgress: 37,
      isActive: false,
      integrity: 41,
      maxIntegrity: 100,
    };
    expect(
      await db.getRepository(ColonyField).findOneByOrFail({ id: field.id }),
    ).toMatchObject(expected);
    const commodityId = catalogIds.commodity.map[2];
    await db.query('UPDATE commodity_defs SET name=$1 WHERE id=$2', [
      'Admin Doonium',
      commodityId,
    ]);
    const snapshot = await captureGameDataSnapshot(db.manager);
    const deployedStateHash = deploymentStateHash(await captureDeploymentState(db, true));
    const dump = await container.exec([
      'pg_dump',
      '-U',
      container.getUsername(),
      '-d',
      container.getDatabase(),
      '-Fc',
      '-f',
      '/tmp/catalog.dump',
    ]);
    expect(dump.exitCode).toBe(0);
    expect(
      (
        await container.exec([
          'createdb',
          '-U',
          container.getUsername(),
          'catalog_restored',
        ])
      ).exitCode,
    ).toBe(0);
    const restore = await container.exec([
      'pg_restore',
      '-U',
      container.getUsername(),
      '-d',
      'catalog_restored',
      '--exit-on-error',
      '/tmp/catalog.dump',
    ]);
    expect(restore.exitCode).toBe(0);
    const url = new URL(container.getConnectionUri());
    url.pathname = '/catalog_restored';
    restored = await createIntegrationDataSource(url.toString()).initialize();
    expect(await restored.showMigrations()).toBe(false);
    compareDeploymentState(beforeDeployment, await captureDeploymentState(restored));
    expect(deploymentStateHash(await captureDeploymentState(restored, true))).toBe(deployedStateHash);
    await verifyDeploymentCatalog(restored);
    await restored.query('UPDATE research SET progress=progress+1 WHERE "userId"=$1', [user.id]);
    expect(() => compareDeploymentState(beforeDeployment, {})).toThrow('Spielstandsanzahl');
    const changedResearch = await captureDeploymentState(restored);
    expect(() => compareDeploymentState(beforeDeployment, changedResearch)).toThrow('research');
    await restored.query('UPDATE research SET progress=progress-1 WHERE "userId"=$1', [user.id]);
    await restored.query('UPDATE colony_storage SET amount=amount+1 WHERE "colonyId"=$1', [colony.id]);
    const changedResources = await captureDeploymentState(restored);
    expect(() => compareDeploymentState(beforeDeployment, changedResources)).toThrow('colony_storage');
    await restored.query('UPDATE colony_storage SET amount=amount-1 WHERE "colonyId"=$1', [colony.id]);
    expect(await captureGameDataSnapshot(restored.manager)).toEqual(snapshot);
    expect(
      await restored.query(
        'SELECT record FROM retired_research_records ORDER BY id',
      ),
    ).toEqual(retiredRecords);
    expect(
      await restored.query(
        'SELECT "techId",progress,"spentPoints","remainingPoints" FROM research WHERE "userId"=$1',
        [user.id],
      ),
    ).toEqual(activeResearch);
    expect(
      await restored
        .getRepository(ColonyField)
        .findOneByOrFail({ id: field.id }),
    ).toMatchObject(expected);
    await importGameDataSnapshot(restored.manager, snapshot);
    const data = new GameDataService(restored);
    await data.onModuleInit();
    expect(data.getCommodity(commodityId)?.name).toBe('Admin Doonium');
    expect(data.getShipClassDefByKey('REBEL_FIGHTER_X_WING')).toMatchObject({
      crewMin: 1,
      crewMax: 5,
    });
    expect(
      await restored.query(
        'SELECT "researchMultiplier" FROM faction_modifiers WHERE "factionId"=$1',
        [faction.id],
      ),
    ).toEqual([{ researchMultiplier: 1.75 }]);
  }, 360000);
});
