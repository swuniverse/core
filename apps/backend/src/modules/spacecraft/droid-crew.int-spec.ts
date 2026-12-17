import 'reflect-metadata';
import { Faction } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import { AddDroidCrewSpecies20261215100000 } from '../../database/migrations/20261215100000-add-droid-crew-species';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyCrewTrainingQueue } from '../colony/entities/colony-crew-training-queue.entity';
import { Colony } from '../colony/entities/colony.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew } from '../colony/entities/crew.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import { User } from '../auth/user.entity';
import { listCrewSpeciesSelection, loadCrewSpeciesRoller, selectCrewSpecies } from './crew-species';
import { createDroidCrew } from './droid-crew';
import { CrewSpecies } from './entities/crew-species.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';

const DROID = 0;

describe('Droid crew (PostgreSQL)', () => {
  let db: DataSource;
  let player: User;
  let colony: Colony;
  let ship: Spacecraft;
  let tradePostId: number;

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(db);
    player = await createUser(db, { faction: Faction.REBEL_ALLIANCE });
    const layer = await db.getRepository(Layer).save({ name: 'Droiden', width: 1, height: 1 });
    const field = await db.getRepository(GalaxyField).save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: 1 });
    const locationId = (await db.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
    const hull = await db.getRepository(ShipClassDef).save({ key: 'DROID_TEST', name: 'Test', category: 'SHIP', role: 'SCOUT' });
    ship = await db.getRepository(Spacecraft).save({ name: 'Falke', userId: player.id, shipClassId: hull.id, locationId, crewMax: 9 });
    colony = await db.getRepository(Colony).save({ name: 'Hoth', userId: player.id, colonyClassId: 800800001 } as Colony);
    colony.changeable = await db.getRepository(ColonyChangeable).save({ colonyId: colony.id });
    tradePostId = (await db.getRepository(TradePost).save({ name: 'Posten', networkId: 1, ownerId: player.id, locationId, storageLimit: 10 } as never as TradePost)).id;
  });

  const create = (amount: number, place: Parameters<typeof createDroidCrew>[4]) =>
    db.transaction((manager) => createDroidCrew(manager, undefined, player.id, amount, place));
  const recruit = async (amount: number, place: Partial<CrewAssignment>) => {
    for (let index = 0; index < amount; index += 1) {
      const { id } = await db.getRepository(Crew).save({ userId: player.id, name: 'Rekrut' });
      await db.getRepository(CrewAssignment).save({ crewId: id, userId: player.id, ...place });
    }
  };
  const left = async () => {
    const crew = await db.getRepository(Crew).findBy({ userId: player.id });
    return { droids: crew.filter((member) => member.speciesId === DROID).length, others: crew.filter((member) => member.speciesId !== DROID).length };
  };
  function crewService(limit: number) {
    const service = new ColonyCrewService(
      db.getRepository(Colony), db.getRepository(ColonyChangeable), db.getRepository(ColonyCrewTrainingQueue),
      db.getRepository(Crew), db.getRepository(CrewAssignment), db.getRepository(Spacecraft),
      undefined as never, undefined as never, undefined as never,
    );
    jest.spyOn(service, 'getLocalCrewLimit').mockResolvedValue(limit);
    jest.spyOn(service, 'getGlobalCrewLimit').mockResolvedValue(limit);
    return service;
  }

  it('creates droids aboard, on the ground and at a trade post', async () => {
    await create(2, { spacecraftId: ship.id });
    await create(3, { colonyId: colony.id });
    await create(1, { tradePostId });
    expect(await left()).toEqual({ droids: 6, others: 0 });
    expect(await db.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({ crew: 2 });
    expect(await db.getRepository(CrewAssignment).findBy({ spacecraftId: ship.id })).toMatchObject([{ slot: 'CREWMAN' }, { slot: 'CREWMAN' }]);
    expect(await db.getRepository(ColonyChangeable).findOneByOrFail({ colonyId: colony.id })).toMatchObject({ trainedCrew: 3 });
    expect(await db.getRepository(CrewAssignment).countBy({ tradePostId })).toBe(1);
  });

  it('can neither be selected nor come out of training', async () => {
    expect((await listCrewSpeciesSelection(db.manager, player.id)).map((species) => species.id)).not.toContain(DROID);
    await expect(selectCrewSpecies(db.manager, player.id, DROID)).rejects.toThrow('kann nicht ausgewählt werden');
    const roll = await loadCrewSpeciesRoller(db.manager, player.id);
    for (let index = 0; index < 50; index += 1) expect(roll().speciesId).not.toBe(DROID);
  });

  it('counts against the crew limit, so training pauses', async () => {
    const service = crewService(4);
    await create(6, { colonyId: colony.id });
    expect(await service.getRemainingCount(player.id)).toBe(0);
    expect(await service.getFreeAssignmentCount(colony)).toBe(0);
  });

  it('costs nobody their place when a find exceeds the limits', async () => {
    const service = crewService(4);
    await recruit(3, { colonyId: colony.id });
    await recruit(1, { spacecraftId: ship.id });
    await create(6, { colonyId: colony.id });
    expect(await service.removeExcessColonyCrew(colony)).toBe(0);
    expect(await service.enforceGlobalCrewLimit(player.id)).toBe(0);
    expect(await left()).toEqual({ droids: 6, others: 4 });
  });

  it('dismisses only regular crew when there is too much of it', async () => {
    const service = crewService(2);
    await create(2, { colonyId: colony.id });
    await recruit(3, { colonyId: colony.id });
    expect(await service.removeExcessColonyCrew(colony)).toBe(1);
    await create(1, { spacecraftId: ship.id });
    await recruit(2, { spacecraftId: ship.id });
    jest.spyOn(service, 'getGlobalCrewLimit').mockResolvedValue(0);
    expect(await service.enforceGlobalCrewLimit(player.id)).toBe(4);
    expect(await left()).toEqual({ droids: 3, others: 0 });
    expect(await db.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({ crew: 1 });
  });

  it('removes and restores the species with its migration', async () => {
    await create(1, { colonyId: colony.id });
    const migration = new AddDroidCrewSpecies20261215100000();
    const runner = db.createQueryRunner();
    await migration.down(runner);
    expect(await db.getRepository(CrewSpecies).existsBy({ id: DROID })).toBe(false);
    expect(await left()).toEqual({ droids: 0, others: 1 });
    await migration.up(runner);
    await migration.up(runner);
    await runner.release();
    expect(await db.getRepository(CrewSpecies).findOneByOrFail({ id: DROID })).toMatchObject({ name: 'Droide', factions: [], standard: true });
  });
});
