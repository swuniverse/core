import { hangarBuildCosts as legacyHangarCosts } from '../../database/migrations/support/ship-values-v1';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { SpacecraftModule } from '../../modules/spacecraft/entities/spacecraft-module.entity';
import { SpacecraftStatsService } from '../../modules/spacecraft/spacecraft-stats.service';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { SpacecraftController } from '../../modules/spacecraft/spacecraft.controller';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { seedGameData } from '../../modules/game-data/game-data-sync';
import { createIntegrationDataSource } from './data-source';
import { remapCommodityJson } from '../../database/migrations/support/fabrication-values-v1';
import { remapCatalogReferences } from '../../database/migrations/support/catalog-references-v1';
import { readFileSync as readMapping } from 'node:fs';
const commodityMap = JSON.parse(readMapping(join(__dirname, '../../database/migrations/support/fabrication-commodity-ids-v1.json'), 'utf8')) as Record<string, number>;
const completeCommodityMap = JSON.parse(readMapping(join(__dirname, '../../database/migrations/support/swu-catalog-ids.json'), 'utf8')).commodity.map as Record<string, number>;
const consumerValues = JSON.parse(readFileSync(join(__dirname, '../../database/migrations/support/consumer-values-v1.json'), 'utf8')) as {
  stations: Array<{ shipClassKey: string; specialModuleCommodityIds: number[]; buildCosts?: Array<{commodityId:number;amount:number}> }>;
};

const fixture = join(__dirname, 'fixtures/wave-one-reference.json');
const xWing = 'REBEL_FIGHTER_X_WING';

async function observe(source: DataSource) {
  const data = new GameDataService(source);
  await data.onModuleInit();
  const fabrication = data.getAllFabricationItems();
  const statisticIds = new Set([
    ...fabrication.map(({ outputCommodityId }) => outputCommodityId),
    ...[11201,11202,11203,11204,11205,11206].map(id => commodityMap[id]),
  ]);
  const controller = Object.assign(
    Object.create(SpacecraftController.prototype),
    {
      gameData: data,
    },
  ) as SpacecraftController;
  return JSON.parse(
    JSON.stringify({
      classes: Object.fromEntries(
        data.getShipClassDefs().map((hull) => {
          const definition = hull;
          const rump = data.getShipyardRumpStats(hull.key);
          return [
            hull.key,
            {
              definition,
              rump:
                rump &&
                Object.fromEntries(
                  Object.entries(rump).filter(
                    ([field]) =>
                      !['shipClassKey', 'resourceOnly'].includes(field),
                  ),
                ),
              crewPositions: data.getRumpCrewPositions(hull.key),
              fullyLoadedStart: data.hasFullyLoadedStart(hull.key),
              moduleRules: data.getShipyardRumpModuleRules(hull.key)
                ?.moduleRules,
              slots: data.getShipClassSlotRuleForShipClass(hull),
              hangar: data.getHangarShipDef(hull.key),
              allowedItems: fabrication
                .filter((item) =>
                  data.isShipyardModuleAllowedForShipClass(item, hull),
                )
                .map((item) => item.itemKey),
            },
          ];
        }),
      ),
      modules: data.getAllModules(),
      availableModules: controller.getAvailableModules(),
      fabrication,
      moduleStatistics: [...statisticIds]
        .sort((a, b) => a - b)
        .flatMap((id) => data.getShipyardModuleStats(id) ?? []),
    }),
  );
}

/**
 * Leaves out what later balance migrations changed on purpose (ArmourAndShieldsInPercent, WeaponsByTargetSize,
 * ReactorLoadAndClassCrew, NoSpecialSlotOnFighters): the special slot of fighters and shuttles, the values of armour, shields and guns, the ion cannon, which guns a hull may take, the
 * reactor load and the crew of the classes. Everything else is compared.
 */
function withoutLaterBalance<T>(reference: T): T {
  const ION = 'Ionenkanone';
  const copy = structuredClone(reference) as any;
  const isIon = (row: any) => row.name === ION || row.moduleType === ION || (row.outputCommodityId >= 800000401 && row.outputCommodityId <= 800000406);
  for (const key of ['modules', 'availableModules', 'fabrication', 'moduleStatistics'])
    copy[key] = copy[key].filter((row: any) => !isIon(row));
  for (const module of [...copy.modules, ...copy.availableModules]) {
    if (module.category === 'HULL') delete module.public?.baseHullPoints;
    if (module.category === 'SHIELDS') delete module.secret?.baseShieldStrength;
    if (module.name === 'Schwerer Turbolaser') delete module.secret?.baseDamage;
    delete module.secret?.fighterHitFactor;
    delete module.public?.reactorLoad;
  }
  const guns = /^module\.weapons?\.(turbolaser|blasterkanone|schwerer-turbolaser|schwere-blasterkanone|ionenkanone)-/;
  const special = new Set(copy.fabrication.filter((item: any) => item.shipyardType === 'SPECIAL').map((item: any) => item.itemKey));
  for (const value of Object.values<any>(copy.classes)) {
    value.allowedItems = value.allowedItems.filter((itemKey: string) => !guns.test(itemKey));
    if (value.slots?.slots.some((slot: any) => slot.slotId === 'fighter-cargo-1')) {
      value.slots.slots = value.slots.slots.filter((slot: any) => slot.slotId !== 'fighter-cargo-1');
      value.allowedItems = value.allowedItems.filter((itemKey: string) => !special.has(itemKey));
    }
    delete value.definition.baseModuleCrew;
    delete value.definition.massProduced;
    if (value.definition.key?.startsWith('EMPIRE_FIGHTER_TIE_'))
      for (const field of ['buildCosts', 'buildEnergyCost', 'defaultTorpedoAmount', 'defaultModuleCommodityIds']) delete value.hangar[field];
    if (value.definition.buildMode === 'MODULE') delete value.definition.crewMin;
  }
  return copy;
}

describe('Wave one gameplay reference (PostgreSQL)', () => {
  let source: DataSource;
  let beforeSeed: Awaited<ReturnType<typeof observe>>;

  let container: StartedPostgreSqlContainer;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').withTmpFs({ '/var/lib/postgresql/data': 'rw' }).start();
    source = await createIntegrationDataSource(
      container.getConnectionUri(),
    ).initialize();
    const previousPath = process.env.GAME_DATA_PATH;
    try {
      process.env.GAME_DATA_PATH = join(__dirname, 'missing-wave-one-catalog');
      await source.runMigrations({ transaction: 'each' });
    } finally {
      if (previousPath === undefined) delete process.env.GAME_DATA_PATH;
      else process.env.GAME_DATA_PATH = previousPath;
    }
    beforeSeed = await observe(source);
    await source.transaction((manager) =>
      seedGameData(manager),
    );
  }, 120_000);
  afterAll(async () => {
    try {
      if (source?.isInitialized) await source.destroy();
    } finally {
      await container?.stop();
    }
  });

  it('serves the frozen reference from both migration and development seed', async () => {
    const seeded = await observe(source);
    const expected = JSON.parse(readFileSync(fixture, 'utf8'));
    for (const [shipClassKey, value] of Object.entries(
      expected.classes,
    ) as Array<[string, any]>) {
      const { rump, definition, slots, hangar } = value;
      delete definition.crewFromClass;
      const station = consumerValues.stations.find(row => row.shipClassKey === shipClassKey);
      if (station) {
        const { shipClassKey: _key, buildCosts, ...values } = station;
        if (buildCosts) definition.buildCosts = buildCosts;
        definition.station = { ...values, ...definition.station,
          specialModuleCommodityIds: station.specialModuleCommodityIds };
      }
      if (rump)
        value.rump = { moduleLevel: rump.moduleLevel, epsCost: rump.epsCost };
      if (slots) {
        definition.allowedBuildingFunctionIds ??=
          slots.allowedBuildingFunctionIds;
        value.slots = {
          shipClassKey,
          layoutKey: slots.layoutKey,
          imageKey: slots.imageKey,
          slots: slots.slots,
        };
      }
      if (hangar) {
        hangar.startCosts ??= [];
        hangar.buildCosts = legacyHangarCosts(hangar, 1, (id) =>
          expected.fabrication.find(
            (item: { outputCommodityId: number }) =>
              item.outputCommodityId === id,
          ),
        );
      }
    }
    const sourceFields = ['stuModuleId','stuName','stuSourceCommodityId','stuSourceTechId','stuRawName','source','costSource','durationSource'];
    for (const item of expected.fabrication) {
      for (const field of sourceFields) delete item[field];
      item.moduleLevel ??= null;
      item.shipyardType ??= null;
      item.shipyardGroup ??= null;
      if (item.shipyardModuleStats) {
        for (const field of [...sourceFields, 'type']) delete item.shipyardModuleStats[field];
        item.shipyardModuleStats.shipyardType = item.shipyardType;
        item.shipyardModuleStats.shipyardGroup = item.shipyardGroup;
      }
    }
    for (const stat of expected.moduleStatistics) {
      const item = expected.fabrication.find((i: { outputCommodityId: number }) => i.outputCommodityId === stat.outputCommodityId);
      for (const field of [...sourceFields, 'type']) delete stat[field];
      stat.shipyardType = item?.shipyardType ?? 'SHIELDS';
      stat.shipyardGroup = item?.shipyardGroup ?? 'DEFENSE_SYSTEMS';
    }
    const migratedExpected = withoutLaterBalance(remapCatalogReferences(remapCommodityJson(expected, completeCommodityMap)));
    expect(withoutLaterBalance(beforeSeed)).toStrictEqual(migratedExpected);
    expect(withoutLaterBalance(seeded)).toStrictEqual(migratedExpected);
    expect(Object.keys(seeded.classes)).toHaveLength(76);
    expect(seeded.modules).toHaveLength(37);
    expect(seeded.fabrication).toHaveLength(179);
    expect(seeded.moduleStatistics).toHaveLength(159);
  });

  it('splits shared rumps and leaves escape pods without one', async () => {
    const rows = await source.query(
      'SELECT "shipClassKey", "epsCost" FROM ship_rumps WHERE "shipClassKey" = ANY($1) ORDER BY "shipClassKey"',
      [
        [
          'REBEL_FIGHTER_X_WING',
          'REBEL_FIGHTER_B_WING',
          'REBEL_ESCAPE_PODS',
          'IMPERIAL_ESCAPE_PODS',
        ],
      ],
    );
    expect(rows).toEqual([
      { shipClassKey: 'REBEL_FIGHTER_B_WING', epsCost: 90 },
      { shipClassKey: 'REBEL_FIGHTER_X_WING', epsCost: 90 },
    ]);
  });

  it('uses the effective crew and hangar values for the X-Wing', async () => {
    const [persisted] = await source.query(
      'SELECT "crewMin", "crewMax" FROM ship_class_defs WHERE key=$1',
      [xWing],
    );
    expect(persisted).toEqual({ crewMin: 1, crewMax: 2 });
    const { classes } = await observe(source);
    expect(classes[xWing].definition).toMatchObject({ crewMin: 1, crewMax: 2 });
    expect(classes[xWing].hangar.buildCosts).toContainEqual({
      commodityId: 800000276,
      amount: 210,
    });
    expect(classes[xWing].hangar.defaultModuleCommodityIds).toContain(commodityMap[11901]);
    expect(classes.REBEL_DEPOT_LARGE.definition.station).toMatchObject({
      requiredWorkbees: 20,
      dockCapacity: 20,
    });
  });
  it('applies the installed crew transport bonus only while the module is active', async () => {
    const data = new GameDataService(source);
    await data.onModuleInit();
    const hull = await source
      .getRepository(ShipClassDef)
      .findOneByOrFail({ key: xWing });
    const module = source.getRepository(SpacecraftModule).create({
      moduleType: 'Crewtransport-Modul',
      level: 3,
      integrity: 100,
      isActive: true,
    });
    const stats = new SpacecraftStatsService(data);
    expect(stats.calculateStats(hull, [module]).crewMax).toBe(32);
    module.isActive = false;
    expect(stats.calculateStats(hull, [module]).crewMax).toBe(2);
  });
  it('detects an edited crew bonus in the database-backed reference', async () => {
    const expected = JSON.parse(readFileSync(fixture, 'utf8'));
    await source.query(
      `UPDATE module_public_values SET "baseCrewCapacity" = 11
       WHERE name = 'Crewtransport-Modul'`,
    );
    const edited = await observe(source);
    expect(
      edited.modules.find(
        (entry: { name: string }) => entry.name === 'Crewtransport-Modul',
      ),
    ).toMatchObject({ public: { baseCrewCapacity: 11 } });
    const previous = expected.modules.find(
      (entry: { name: string }) => entry.name === 'Crewtransport-Modul',
    );
    expect(previous.public.baseCrewCapacity).toBe(10);
  });
});
