import { DataSource } from 'typeorm';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { Crew } from '../../modules/colony/entities/crew.entity';
import { CrewAssignment } from '../../modules/colony/entities/crew-assignment.entity';
import { Spacecraft } from '../../modules/spacecraft/entities/spacecraft.entity';
import { ShipClassService } from '../../modules/spacecraft/ship-class.service';
import { FLEET_POINTS_SQL } from '../../modules/game-data/ship-class-rules';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const classDef = (key: string, buildMode: string, hullBase: number, crew = { crewMin: 1, crewMax: 1 }, sizeClass = 1) => ({
  key, name: key, category: 'FIGHTER', role: 'PULSE', factionKey: null, unlockTechId: null,
  buildTimeTicks: 0, cargoCapacity: 0, ...crew,
  hullBase, shieldBase: 1, epsBase: 1, batteryBase: 0,
  reactorBase: 0, warpdriveBase: 0, evadeBase: 0, hitChanceBase: 0,
  sensorRangeBase: 0, torpedoStorageBase: 0, flightEnergyCost: 0,
  prestige: 0, starterAllowed: false, isNpc: false, buildMode, sizeClass,
});

describe('ships of hull classes', () => {
  let source: DataSource;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('are pulled to the class hull on every seeding, however they were built', async () => {
    const defs = [classDef('TEST_HULL_FIGHTER', 'HULL', 150), classDef('TEST_MODULE_CORVETTE', 'MODULE', 400)];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;
    const classes = source.getRepository(ShipClassDef);
    const service = new ShipClassService(classes, source.getRepository(FactionEntity), gameData);
    await service.seedDefaults();

    const user = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    const hullClass = await classes.findOneByOrFail({ key: 'TEST_HULL_FIGHTER' });
    const moduleClass = await classes.findOneByOrFail({ key: 'TEST_MODULE_CORVETTE' });
    const ships = source.getRepository(Spacecraft);
    const ship = async (name: string, shipClassId: number, hull: number, hullMax: number) =>
      (await ships.save({ name, userId: user.id, shipClassId, locationId, runtimeSystems: {}, hull, hullMax } as never) as unknown as { id: number }).id;
    const grown = await ship('mit Modulen gebaut', hullClass.id, 185, 185);
    const damaged = await ship('beschädigt', hullClass.id, 100, 175);
    const exact = await ship('schon richtig', hullClass.id, 120, 150);
    const module = await ship('Modulschiff', moduleClass.id, 520, 520);

    await service.seedDefaults();

    const state = async (id: number) => ships.findOneByOrFail({ id }).then(({ hull, hullMax }) => ({ hull, hullMax }));
    expect(await state(grown)).toEqual({ hull: 150, hullMax: 150 });
    expect(await state(damaged)).toEqual({ hull: 100, hullMax: 150 });
    expect(await state(exact)).toEqual({ hull: 120, hullMax: 150 });
    expect(await state(module)).toEqual({ hull: 520, hullMax: 520 });
  });
  it('reports ships and records that point at a ship class that does not exist', async () => {
    const defs = [classDef('TEST_MODULE_CORVETTE', 'MODULE', 400)];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;
    const service = new ShipClassService(source.getRepository(ShipClassDef), source.getRepository(FactionEntity), gameData);
    await service.seedDefaults();
    expect(await service.findOrphanClassReferences()).toEqual([]);

    const user = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    await source.getRepository(Spacecraft).save({ name: 'Waise', userId: user.id, shipClassId: 9999, locationId, runtimeSystems: {}, hull: 1, hullMax: 1 } as never);

    expect(await service.findOrphanClassReferences()).toEqual([{ table: 'spacecraft', shipClassId: 9999, count: 1 }]);
  });

  it('mans droid ships once when their class needs more crew, and counts them by it', async () => {
    const defs = [
      classDef('TEST_DROID_CRUISER', 'DROID', 4050, { crewMin: 12, crewMax: 12 }, 5),
      classDef('TEST_DROID_FIGHTER', 'DROID', 80, { crewMin: 0, crewMax: 0 }, 1),
      classDef('TEST_CREWED_CORVETTE', 'MODULE', 400, { crewMin: 6, crewMax: 14 }, 2),
    ];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;
    const classes = source.getRepository(ShipClassDef);
    const service = new ShipClassService(classes, source.getRepository(FactionEntity), gameData);
    await service.seedDefaults();

    const user = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    const classId = async (key: string) => (await classes.findOneByOrFail({ key })).id;
    const ships = source.getRepository(Spacecraft);
    const ship = async (name: string, shipClassId: number, values: Record<string, unknown>) =>
      (await ships.save({ name, userId: user.id, shipClassId, locationId, runtimeSystems: {}, ...values } as never) as unknown as { id: number }).id;
    const cruiser = await ship('Droidenkreuzer', await classId('TEST_DROID_CRUISER'), { crewRequired: 0, crewMax: 0, crew: 0 });
    const staffed = await ship('Droidenkreuzer mit Crew', await classId('TEST_DROID_CRUISER'), { crewRequired: 5, crewMax: 12, crew: 3 });
    for (let index = 0; index < 3; index += 1) {
      const { id } = await source.getRepository(Crew).save({ userId: user.id, name: 'Rekrut' });
      await source.getRepository(CrewAssignment).save({ crewId: id, userId: user.id, spacecraftId: staffed });
    }
    const current = await ship('Längst angepasst', await classId('TEST_DROID_CRUISER'), { crewRequired: 60, crewMax: 60, crew: 0 });
    const wreck = await ship('Zerstört', await classId('TEST_DROID_CRUISER'), { crewRequired: 12, crewMax: 12, crew: 0, status: 'DESTROYED' });
    const fighter = await ship('Droidenjäger', await classId('TEST_DROID_FIGHTER'), { crewRequired: 0, crewMax: 0, crew: 0 });
    const corvette = await ship('Korvette', await classId('TEST_CREWED_CORVETTE'), { crewRequired: 9, crewMax: 14, crew: 9 });
    const fleet = (await source.getRepository('Fleet').save({ name: 'Flotte', userId: user.id, leaderId: cruiser }) as unknown as { id: number }).id;
    await ships.update([cruiser, fighter, corvette], { fleetId: fleet });

    // The next release: the class needs the full crew of its size. The backend may start before the migrations.
    Object.assign(defs[0], { crewMin: 60, crewMax: 100 });
    await source.query('DELETE FROM crew_species WHERE id = 0');
    await service.seedDefaults();
    await service.seedDefaults();

    const state = async (id: number) => ships.findOneByOrFail({ id }).then(({ crewRequired, crewMax, crew }) => ({ crewRequired, crewMax, crew }));
    expect(await state(cruiser)).toEqual({ crewRequired: 60, crewMax: 100, crew: 60 });
    expect(await state(staffed)).toMatchObject({ crewRequired: 60, crew: 60 });
    expect(await state(current)).toMatchObject({ crewRequired: 60, crew: 0 });
    expect(await state(wreck)).toMatchObject({ crewRequired: 60, crew: 0 });
    expect(await source.getRepository(Crew).countBy({ speciesId: 0 })).toBe(60 + 57);
    expect(await state(fighter)).toEqual({ crewRequired: 0, crewMax: 0, crew: 0 });
    expect(await state(corvette)).toEqual({ crewRequired: 9, crewMax: 14, crew: 9 });

    // The fleet counts the droid cruiser by its crew (60), the droid fighter as 1 and the crewed corvette by its crew (9).
    const [row] = await source.query(
      `SELECT SUM(${FLEET_POINTS_SQL})::int AS points
         FROM "spacecraft" s JOIN "ship_class_defs" c ON c."id" = s."shipClassId" WHERE s."fleetId" = $1`,
      [fleet],
    );
    expect(row.points).toBe(60 + 1 + 9);
  });
  it('keeps the class id and its ships when a class is renamed', async () => {
    const classes = source.getRepository(ShipClassDef);
    const user = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    const legacy = await classes.save({ key: 'REBEL_DESTROYER_DREADNOUGHT', name: 'Dreadnought-Kreuzer', category: 'DESTROYER', role: 'PHASER' });
    const shipId = (await source.getRepository(Spacecraft).save({ name: 'Altschiff', userId: user.id, shipClassId: legacy.id, locationId, runtimeSystems: {} } as never) as unknown as { id: number }).id;
    const defs = [{ ...classDef('REBEL_DESTROYER_MC40A', 'MODULE', 1675, { crewMin: 25, crewMax: 35 }, 4), category: 'DESTROYER', role: 'STANDARD', name: 'MC-40a Leichter Kreuzer' }];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;

    await new ShipClassService(classes, source.getRepository(FactionEntity), gameData).seedDefaults();

    expect(await classes.findOneBy({ key: 'REBEL_DESTROYER_DREADNOUGHT' })).toBeNull();
    expect(await classes.findOneByOrFail({ key: 'REBEL_DESTROYER_MC40A' })).toMatchObject({ id: legacy.id, name: 'MC-40a Leichter Kreuzer', role: 'STANDARD' });
    expect((await source.getRepository(Spacecraft).findOneByOrFail({ id: shipId })).shipClassId).toBe(legacy.id);
  });
  it('never renames an old key that is a class of the game data again', async () => {
    const classes = source.getRepository(ShipClassDef);
    const old = await classes.save({ key: 'REBEL_ESCORT_HAMMERHEAD', name: 'Alter Hammerhead', category: 'CORVETTE', role: 'TORPEDO' });
    const current = await classes.save({ key: 'REBEL_CORVETTE_HAMMERHEAD', name: 'Hammerhead', category: 'CORVETTE', role: 'TORPEDO' });
    // Both keys are classes in the game data: a leftover legacy mapping must not delete or rename either of them.
    const defs = [classDef('REBEL_ESCORT_HAMMERHEAD', 'MODULE', 400), classDef('REBEL_CORVETTE_HAMMERHEAD', 'MODULE', 400)];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;
    const service = new ShipClassService(classes, source.getRepository(FactionEntity), gameData);

    await service.seedDefaults();
    await service.seedDefaults();

    expect((await classes.findOneByOrFail({ key: 'REBEL_ESCORT_HAMMERHEAD' })).id).toBe(old.id);
    expect((await classes.findOneByOrFail({ key: 'REBEL_CORVETTE_HAMMERHEAD' })).id).toBe(current.id);
  });
});
