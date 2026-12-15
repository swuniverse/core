import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { RestaffShipCrewPositions20261218090000 } from '../../database/migrations/20261218090000-restaff-ship-crew-positions';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { GameDataService } from '../game-data/game-data.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { CrewPositionStaffingService } from './crew-position-staffing.service';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';

describe('one-time crew position restaffing (PostgreSQL, sc-WP-CREW-6)', () => {
  let dataSource: DataSource;
  let gameData: GameDataService;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    gameData = new GameDataService(dataSource);
    await gameData.onModuleInit();
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });
  beforeEach(() => resetDatabase(dataSource));

  it('turns all-CREWMAN ship crew into STU positions, keeps guests and colony crew untouched', async () => {
    const me = await createUser(dataSource, { username: 'me' });
    const guest = await createUser(dataSource, { username: 'guest' });
    const layer = await dataSource.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await dataSource.getRepository(GalaxyField).save({ layerId: layer.id, cx: 2, cy: 3, fieldTypeId });
    const locationId = (await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
    // Miranda-class rump 3101: CAPTAIN 1, COMMAND 1, SECURITY 1, TECHNICAL 2, NAVIGATION 1.
    const key = gameData.getShipClassDefs().find((def) => def.key === 'REBEL_CORVETTE_HAMMERHEAD')!.key;
    const shipClass =
      (await dataSource.getRepository(ShipClassDef).findOneBy({ key })) ??
      (await dataSource.getRepository(ShipClassDef).save({ key, name: 'Miranda', category: 'ESCORT', role: 'PHASER' }));
    const ship = await dataSource.getRepository(Spacecraft).save({
      name: 'Falke', userId: me.id, shipClassId: shipClass.id, locationId, runtimeSystems: {}, hullMax: 100, crewRequired: 1,
    } as Partial<Spacecraft> as Spacecraft);
    const board = async (userId: number) => {
      const member = await dataSource.getRepository(Crew).save({ userId, name: 'Crew' } as Crew);
      await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId, spacecraftId: ship.id, slot: CrewType.CREWMAN } as CrewAssignment);
      return member.id;
    };
    const own = [];
    for (let i = 0; i < 8; i++) own.push(await board(me.id));
    const guestId = await board(guest.id);

    const runner = dataSource.createQueryRunner();
    await new RestaffShipCrewPositions20261218090000().up(runner);
    await runner.release();
    const service = new CrewPositionStaffingService(dataSource, gameData);
    await service.onApplicationBootstrap();
    await service.onApplicationBootstrap(); // idempotent

    const slots = await dataSource.getRepository(CrewAssignment).find({ where: { spacecraftId: ship.id }, order: { crewId: 'ASC' } });
    const bySlot = (userId: number) =>
      slots.filter((row) => row.userId === userId).reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.slot!]: (acc[row.slot!] ?? 0) + 1 }), {});
    expect(bySlot(me.id)).toEqual({ CAPTAIN: 1, COMMAND: 1, SECURITY: 1, TECHNICAL: 2, NAVIGATION: 1, CREWMAN: 2 });
    expect(slots.find((row) => row.crewId === guestId)?.slot).toBe(CrewType.CREWMAN);
    expect(own).toHaveLength(8);
  });
});
