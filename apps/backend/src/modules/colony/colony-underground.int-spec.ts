import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyOwnershipService } from './colony-ownership.service';
import { ColonyProjectionService } from './colony-projection.service';
import { ColonyService } from './colony.service';
import { COLONY_FUNCTION_IDS } from './colony.constants';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { ColonyCrewTrainingQueue } from './entities/colony-crew-training-queue.entity';
import { ColonyField } from './entities/colony-field.entity';
import { Colony } from './entities/colony.entity';

/** The conversion to SWU planets put some buildings underground, also for players who cannot see that layer yet. */
describe('underground buildings without underground knowledge (PostgreSQL)', () => {
  const SPACEPORT = 800300511;
  const TRAINABLE = 5;
  let db: DataSource;
  let gameData: GameDataService;
  let service: ColonyService;
  let projection: ColonyProjectionService;
  let userId: number;
  let colonyId: number;

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    gameData = new GameDataService(db);
    await gameData.onModuleInit();
  });
  afterAll(async () => db?.destroy());

  beforeEach(async () => {
    await resetDatabase(db, { withoutShipClasses: true });
    userId = (await createUser(db)).id;
    colonyId = (await db.getRepository(Colony).save({ userId, name: 'Basis', colonyClassId: 800800001 } as object) as Colony).id;
    await db.getRepository(ColonyChangeable).save({ colonyId, workless: 20 });
    const field = (fieldIndex: number, buildingId: number | null) => ({
      colonyId, fieldIndex, buildingId, fieldType: 801000082, terrainTileId: 'U101', layer: 'UNDERGROUND' as const,
      isActive: true, integrity: 1500, maxIntegrity: 1500,
    });
    await db.getRepository(ColonyField).save([field(83, SPACEPORT), field(84, null)]);

    projection = Object.assign(Object.create(ColonyProjectionService.prototype), { gameData });
    service = Object.assign(Object.create(ColonyService.prototype), {
      gameData,
      colonyRepo: db.getRepository(Colony),
      crewTrainingQueueRepo: db.getRepository(ColonyCrewTrainingQueue),
      colonyOwnershipService: new ColonyOwnershipService(db.getRepository(Colony)),
      colonyProjectionService: { toColonyDetail: async (colony: Colony) => projection.toColonySummary(colony, 'hidden') },
      colonyEconomyService: { getCrewTrainingFacility: () => ({ present: true, active: true }) },
      colonyCrewService: {
        getRemainingCount: async () => TRAINABLE, getTrainableCount: async () => TRAINABLE,
        getInTrainingCount: async () => 0, getFreeAssignmentCount: async () => TRAINABLE,
      },
      getColonyTrainableCrewNow: () => TRAINABLE,
    });
  });

  const stored = () => db.getRepository(ColonyField).find({ where: { colonyId }, order: { fieldIndex: 'ASC' } });

  it('keeps buildings and terrain when an action saves the colony', async () => {
    const before = await stored();
    await service.queueCrewTraining(colonyId, userId, 1);
    expect(await stored()).toEqual(before);
  });

  it('keeps the layer hidden, yet lets the spaceport there count', async () => {
    const colony = await service.findOne(colonyId, userId);
    for (const field of colony.fields) expect(field).toMatchObject({ buildingId: null, terrainTileId: null, locked: true });
    const stored = await new ColonyOwnershipService(db.getRepository(Colony)).findOwnedColony(colonyId, userId);
    expect(new ColonyEconomyService(gameData).hasActiveFunction(stored, COLONY_FUNCTION_IDS.AIRFIELD)).toBe(true);
  });
});
