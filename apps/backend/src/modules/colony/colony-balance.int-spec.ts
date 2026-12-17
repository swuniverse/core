import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, type ObjectLiteral } from 'typeorm';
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
import { ColonyTickLockService } from './colony-tick-lock.service';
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
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';
import { calculateColonyBalance, simulateColonyTick, type AccountLifeStandard } from './colony-balance';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';

/**
 * Charakterisierung der Tick-Buchung (Koloniebilanz, siehe GLOSSARY.md).
 * Die Erwartungen halten das Verhalten vor dem Umbau fest und bleiben über
 * alle Schnitte gleich. Boosts kommen aus der DB (users.createdAt, bug_hunter_boosts).
 */
describe('Koloniebilanz: Tick-Buchung (PostgreSQL)', () => {
  const DOONIUM = 800000276;
  const CHEMIKALIEN = 800000336;
  const KUNSTSTOFF = 800000343;
  const DOONIUM_SCHMELZE = 800300373; // +5 Doonium, -5 Energie, 12 Arbeiter, +100 Lager
  const KUNSTSTOFFWERK = 800300409; // -3 Chemikalien, +4 Kunststoff, -7 Energie, 18 Arbeiter, +100 Lager
  const MINING_TILE = 'B640'; // bergbau: PHRIK-Marker nutzbar

  let source: DataSource;
  let module: TestingModule;
  let processor: ColonyTickProcessorService;
  let ownerId: number;
  let colonyId: number;
  const crewLimitAccounts: Array<AccountLifeStandard | undefined> = [];

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    const entities: Array<new () => ObjectLiteral> = [
      Colony,
      ColonyStats,
      ColonyField,
      ColonyStorage,
      ColonyDepositMining,
      ColonyCrewTrainingQueue,
      User,
      Message,
      ColonyChangeable,
      ColonyShipBuildQueue,
      ColonyFabricationQueue,
      ShipClassDef,
    ];
    module = await Test.createTestingModule({
      providers: [
        ColonyTickProcessorService,
        ColonyTickLockService,
        ColonyStatsService,
        ColonyBalanceModifiersLoader,
        ColonyStorageService,
        ColonyEventService,
        BuildingFunctionHooksService,
        { provide: DataSource, useValue: source },
        {
          provide: BuildingLifecycleService,
          useFactory: (config: ConfigService, data: GameDataService, hooks: BuildingFunctionHooksService) =>
            new BuildingLifecycleService(
              source.getRepository(ColonyField),
              source.getRepository(ColonyChangeable),
              config,
              data,
              hooks,
            ),
          inject: [ConfigService, GameDataService, BuildingFunctionHooksService],
        },
        ...entities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: source.getRepository(entity),
        })),
        { provide: ConfigService, useValue: { get: () => undefined } },
        { provide: GameDataService, useFactory: () => new GameDataService(source) },
        {
          provide: ColonyCrewService,
          useValue: { removeExcessColonyCrew: async (_colony: Colony, account?: AccountLifeStandard) => {
            crewLimitAccounts.push(account);
            return 0;
          } },
        },
        { provide: ColonyEconomyService, useValue: { getCrewTrainingFacility: () => ({ active: false }) } },
        { provide: ColonyFabricationService, useValue: { processFabricationQueue: async () => undefined } },
        {
          provide: ColonyDefenseService,
          useValue: { calculateMaxShieldsByFunctions: () => 0, syncShieldCapacity: () => undefined },
        },
      ],
    }).compile();
    await module.init();
    processor = module.get(ColonyTickProcessorService);
  }, 180_000);

  afterAll(async () => {
    await module?.close();
    await source?.destroy();
  });

  beforeEach(async () => {
    crewLimitAccounts.length = 0;
    await resetDatabase(source);
    // Account von heute: Start-Produktionsboost am ersten Tag, Faktor 3.
    const owner = await createUser(source, { createdAt: new Date() });
    ownerId = owner.id;
    await source.query(
      `INSERT INTO "bug_hunter_boosts" ("userId", "expiresAt") VALUES ($1, now() + interval '1 day')`,
      [ownerId],
    );
    const colony = await source.getRepository(Colony).save({
      userId: ownerId,
      name: 'Naboo',
      colonyClassId: 800800001,
    });
    colonyId = colony.id;
    await source.getRepository(ColonyChangeable).save({
      colonyId,
      workers: 30,
      workless: 0,
      maxPopulation: 100,
      energy: 50,
      maxEnergy: 100,
      maxStorage: 0,
    });
    await source.getRepository(ColonyField).save([
      {
        colonyId,
        fieldIndex: 1,
        fieldType: 801000001,
        terrainTileId: MINING_TILE,
        bonusMarker: 'PHRIK',
        buildingId: DOONIUM_SCHMELZE,
        isActive: true,
      },
      { colonyId, fieldIndex: 2, fieldType: 801000001, buildingId: KUNSTSTOFFWERK, isActive: true },
    ]);
    // Zufall fixieren: Kammerjäger-Nachkommaanteil wird nicht ausgezahlt.
    jest.spyOn(Math, 'random').mockReturnValue(0.99);
  });

  afterEach(() => jest.restoreAllMocks());

  const loadColony = () =>
    source.getRepository(Colony).findOneOrFail({
      where: { id: colonyId },
      relations: ['fields', 'changeable', 'stats', 'storage', 'celestialObject'],
      order: { fields: { fieldIndex: 'ASC' } },
    });

  const stored = async (commodityId: number) =>
    (await source.getRepository(ColonyStorage).findOneBy({ colonyId, commodityId }))?.amount ?? 0;

  it('bucht Marker, Start-Boost und Kammerjäger und schaltet den Verbraucher ohne Input ab', async () => {
    const result = await processor.processTick(await loadColony(), 1);

    // 5 Doonium × 2 (PHRIK) × 3 (Start-Boost) = 30, +5 % Kammerjäger = 31,5 → 31 (Zufall fixiert).
    expect(await stored(DOONIUM)).toBe(31);
    expect(await stored(CHEMIKALIEN)).toBe(0);
    expect(result.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'BUILDING_DEACTIVATED',
          fieldIndex: 2,
          buildingId: KUNSTSTOFFWERK,
          reason: 'kein Chemikalien',
          commodityId: CHEMIKALIEN,
        }),
      ]),
    );
    expect(result.events.some((event) => event.type === 'STORAGE_FULL')).toBe(false);

    const after = await loadColony();
    expect(after.fields.find((field) => field.fieldIndex === 2)?.isActive).toBe(false);
    expect(after.fields.find((field) => field.fieldIndex === 1)?.isActive).toBe(true);
    // Nur noch die Schmelze verbraucht Energie.
    expect(after.changeable.energy).toBe(45);
  });

  it('zeigt vor dem Tick denselben Brutto-Wert, den der Tick bucht', async () => {
    const colony = await loadColony();
    const modifiers = await module.get(ColonyBalanceModifiersLoader).forUser(ownerId);
    const shown = calculateColonyBalance(module.get(GameDataService), colony, modifiers).productionDelta.get(DOONIUM);

    await processor.processTick(colony, 1);

    expect(shown).toBe(31);
    expect(await stored(DOONIUM)).toBe(shown);
  });

  it('sagt vor dem Tick dieselben Abschaltungen voraus, die der Tick vornimmt', async () => {
    const colony = await loadColony();
    const modifiers = await module.get(ColonyBalanceModifiersLoader).forUser(ownerId);
    // Eingaben wie in ColonyProjectionService.toColonyDetail: Lager aus colony.storage, ohne Zufall.
    const forecast = simulateColonyTick(module.get(GameDataService), colony, modifiers, {
      storage: new Map(colony.storage.map((item) => [item.commodityId, item.amount])),
      depositsLeft: new Map(),
    });

    const result = await processor.processTick(colony, 1);

    expect(forecast.deactivations.map(({ fieldId: _fieldId, ...entry }) => ({ type: 'BUILDING_DEACTIVATED', ...entry })))
      .toEqual(result.events.filter((event) => event.type === 'BUILDING_DEACTIVATED'));
    expect(forecast.deactivations).toHaveLength(1);
  });

  it('lädt Modifier je Account und zählt abgelaufene Kammerjäger-Boosts nicht', async () => {
    const veteran = await createUser(source, { createdAt: new Date('2020-01-01T00:00:00Z') });
    await source.query(
      `INSERT INTO "bug_hunter_boosts" ("userId", "expiresAt") VALUES ($1, now() - interval '1 day'), ($1, now() + interval '1 day'), ($2, now() + interval '2 days')`,
      [veteran.id, ownerId],
    );

    const modifiers = await module.get(ColonyBalanceModifiersLoader).forUsers([ownerId, veteran.id, 999_999]);

    expect(modifiers.get(ownerId)).toMatchObject({ bugHunterBoosts: 2, productionBoost: expect.objectContaining({ factor: 3 }) });
    // Altaccounts starten den Boost am Launch-Tag, nicht bei der Registrierung.
    expect(modifiers.get(veteran.id)).toMatchObject({ bugHunterBoosts: 1, productionBoost: expect.objectContaining({ startDate: '2026-12-07' }) });
    expect(modifiers.has(999_999)).toBe(false);
  });

  it('poolt den Lebensstandard aller Kolonien eines Accounts mit dem Stand vor dem Tick', async () => {
    // Entscheidung 2026-12-17 (Q2): einmal je Account und Tick, vor jeder Abschaltung.
    const GEN_GEWAECHSHAUS = 800300179; // -1 Chemikalien, +112 Grundversorgung
    const second = await source.getRepository(Colony).save({ userId: ownerId, name: 'Tatooine', colonyClassId: 800800001 });
    await source.getRepository(ColonyChangeable).save({
      colonyId: second.id,
      workers: 18,
      workless: 200,
      maxPopulation: 300,
      energy: 50,
      maxEnergy: 100,
      maxStorage: 0,
    });
    await source.getRepository(ColonyField).save({
      colonyId: second.id,
      fieldIndex: 1,
      fieldType: 801000001,
      buildingId: GEN_GEWAECHSHAUS,
      isActive: true,
    });
    const loader = module.get(ColonyBalanceModifiersLoader);
    const beforeTick = await loader.forUser(ownerId);
    const growPopulation = jest.spyOn(processor, 'growPopulation');

    // Ohne Chemikalien schaltet der Tick das Gewächshaus ab.
    await processor.processTick(
      await source.getRepository(Colony).findOneOrFail({
        where: { id: second.id },
        relations: ['fields', 'changeable', 'stats', 'storage', 'celestialObject'],
      }),
      1,
      beforeTick,
    );

    // Bevölkerung = workers + workless beider Kolonien: 30 + 218 = 248; floor(112 × 100 / 248) = 45.
    expect(beforeTick.lifeStandard).toMatchObject({ absolute: 112, population: 248, percent: 45 });
    expect((await loader.forUser(ownerId)).lifeStandard).toMatchObject({ absolute: 0, percent: 0 });
    // Wachstum und Crew-Limit rechnen im selben Tick mit diesem Pool, nicht mit dem Stand nach der Abschaltung.
    expect(growPopulation.mock.calls[0][1].lifeStandard).toBe(beforeTick.lifeStandard);
    expect(crewLimitAccounts).toEqual([beforeTick.lifeStandard]);
  });

  it('bucht nach Sortierung, füllt bis zur Grenze auf und verwirft den Rest', async () => {
    // Lagergrenze 200 (je +100 von Schmelze und Werk), 190 belegt; Chemikalien reichen, nichts wird abgeschaltet.
    await source.getRepository(ColonyStorage).save([
      { colonyId, commodityId: DOONIUM, amount: 180 },
      { colonyId, commodityId: CHEMIKALIEN, amount: 10 },
    ]);
    const colony = await loadColony();
    colony.storageUsed = 190;

    const result = await processor.processTick(colony, 1);

    // Erst Verbrauch: Kettengebäude samt Verbrauch geboostet, -3 × 3 = -9 Chemikalien (181 belegt).
    // Dann Doonium (Sortierung 2): 31 passen nicht, 19 werden eingelagert.
    expect(await stored(CHEMIKALIEN)).toBe(1);
    expect(await stored(DOONIUM)).toBe(199);
    // Kunststoff (Sortierung 4) kommt nach dem ersten vollen Lager nicht mehr dran.
    expect(await stored(KUNSTSTOFF)).toBe(0);
    expect(result.events).toEqual([expect.objectContaining({ type: 'STORAGE_FULL', commodityId: DOONIUM })]);
  });

  it('behält im Abschalt-Tick den Lagerbonus des abgeschalteten Gebäudes (STU)', async () => {
    // Entscheidung 2026-12-17: abgeschaltete Gebäude zählen wie inaktive weiter zur Lagergrenze (200).
    await source.getRepository(ColonyStorage).save({ colonyId, commodityId: DOONIUM, amount: 90 });
    const colony = await loadColony();
    colony.storageUsed = 90;

    const result = await processor.processTick(colony, 1);

    expect(await stored(DOONIUM)).toBe(121);
    expect(result.events.some((event) => event.type === 'STORAGE_FULL')).toBe(false);
  });
});
