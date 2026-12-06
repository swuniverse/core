import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { type ColonyTickEvent } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import { Message } from '../messaging/entities/message.entity';
import { BuildingFunctionHooksService } from './building-function-hooks.service';
import { BuildingLifecycleService } from './building-lifecycle.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyFabricationService } from './colony-fabrication.service';
import { ColonyStatsService } from './colony-stats.service';
import { ColonyStorageService } from './colony-storage.service';
import { ColonyTickProcessorService } from './colony-tick-processor.service';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { ColonyCrewTrainingQueue } from './entities/colony-crew-training-queue.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { ColonyFabricationQueue } from './entities/colony-fabrication-queue.entity';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyShipBuildQueue } from './entities/colony-ship-build-queue.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { Colony } from './entities/colony.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';

describe('Colony completions (PostgreSQL)', () => {
  let source: DataSource;
  let module: TestingModule;
  let processor: ColonyTickProcessorService;
  let colonyId: number;
  const past = new Date('2026-01-01T00:00:00Z');
  const gameData = {
    getTerraforming: () => ({ toFieldType: '201' }),
    getTerraformingForFieldType: () => [],
    getBuilding: () => ({
      id: 7, name: 'Fabrik', integrity: 100, bevUse: 2, bevPro: 5,
      functions: [],
    }),
    getBuildingFunctions: () => [],
    getHangarShipDef: () => ({
      hangarCommodityId: 90001, displayName: 'Testschiff Rumpf',
    }),
  };

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    const entities = [
      Colony, ColonyStats, ColonyField, ColonyStorage, ColonyDepositMining,
      ColonyCrewTrainingQueue, User, Message, ColonyChangeable,
      ColonyShipBuildQueue, ColonyFabricationQueue, ShipClassDef,
    ];
    module = await Test.createTestingModule({
      providers: [
        ColonyTickProcessorService, ColonyEventService, ColonyStorageService,
        BuildingLifecycleService, BuildingFunctionHooksService,
        ...entities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: source.getRepository(entity),
        })),
        { provide: ConfigService, useValue: { get: () => undefined } },
        { provide: GameDataService, useValue: gameData },
        {
          provide: ColonyStatsService,
          useValue: { calculateSummary: () => ({ effectiveStorageMax: 10 }) },
        },
        { provide: ColonyCrewService, useValue: {} },
        { provide: ColonyEconomyService, useValue: {} },
        { provide: ColonyFabricationService, useValue: {} },
        { provide: ColonyDefenseService, useValue: {} },
      ],
    }).compile();
    processor = module.get(ColonyTickProcessorService);
  }, 180_000);

  afterAll(async () => {
    await module?.close();
    await source?.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(source);
    const owner = await createUser(source);
    const colony = await source.getRepository(Colony).save({
      userId: owner.id, name: 'Naboo', colonyClassId: 1,
    });
    colonyId = colony.id;
    await source.getRepository(ColonyChangeable).save({
      colonyId, workers: 0, workless: 20, maxPopulation: 30, maxStorage: 10,
    });
  });

  function loadColony() {
    return source.getRepository(Colony).findOneOrFail({
      where: { id: colonyId },
      relations: ['fields', 'changeable', 'stats', 'storage', 'celestialObject'],
    });
  }

  it('completes parallel stale copies of one terraforming job only once', async () => {
    await source.getRepository(ColonyField).save({
      colonyId, fieldIndex: 43, fieldType: 101,
      terraformingId: '101201', terraformingFinishesAt: past,
    });
    const copies = await Promise.all([loadColony(), loadColony()]);
    const reports: ColonyTickEvent[][] = [[], []];

    await Promise.all(copies.map((colony, index) =>
      processor.checkBuildingCompletions(colony, reports[index]),
    ));

    expect(reports.flat()).toEqual([
      { type: 'TERRAFORMING_FINISHED', fieldIndex: 43 },
    ]);
    const messages = await source.getRepository(Message).find();
    expect(messages).toHaveLength(1);
    expect(messages[0].body).toBe('Geoengineering auf Feld 43 wurde abgeschlossen.');
    expect(copies.every((colony) => colony.fields[0].terraformingId === null)).toBe(true);
  });
});
