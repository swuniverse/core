import { upsert } from './game-data-upsert';
import {
  importStandardBuildplans,
  type StandardBuildplanDef,
} from './standard-buildplans';
import type { EntityManager } from 'typeorm';
import type { GameDataDomainSync } from './game-data-sync';
import { writeGameDataYaml } from './game-data-yaml';
import type {
  HangarShipDef,
  RumpCrewPositions,
  ShipClassSlotRuleDef,
  ShipClassYamlDef,
  ShipyardRumpModuleRulesDef,
  ShipyardRumpSpecialDef,
  ShipyardRumpStatsDef,
} from './game-data.service';

/** Contents of the `ship-building` files: rumps and ship classes (sh-AUD-02c). */
export interface ShipBuildingDocs {
  rumpStats: Array<ShipyardRumpStatsDef>;
  rumpCrewPositions: Array<{
    shipClassKey: string;
    positions: RumpCrewPositions;
  }>;
  rumpSpecials: ShipyardRumpSpecialDef[];
  rumpModuleRules: ShipyardRumpModuleRulesDef[];
  shipClasses: ShipClassYamlDef[];
  shipClassSlotRules: ShipClassSlotRuleDef[];
  hangarShips: HangarShipDef[];
  standardBuildplans?: StandardBuildplanDef[];
}

const FILES: Record<keyof ShipBuildingDocs, string> = {
  rumpStats: 'ship-building/ship-rump-stats.yaml',
  rumpCrewPositions: 'ship-building/ship-rump-crew-positions.yaml',
  rumpSpecials: 'ship-building/ship-rump-specials.yaml',
  rumpModuleRules: 'ship-building/ship-rump-module-rules.yaml',
  shipClasses: 'ship-building/ship-classes.yaml',
  shipClassSlotRules: 'ship-building/ship-class-slots.yaml',
  hangarShips: 'ship-building/ship-class-hangar.yaml',
  standardBuildplans: 'ship-building/standard-buildplans.yaml',
};
const KEYS = Object.keys(FILES) as Array<keyof ShipBuildingDocs>;

export function writeShipBuildingYaml(
  yamlRoot: string,
  docs: ShipBuildingDocs,
): void {
  for (const key of KEYS)
    writeGameDataYaml(yamlRoot, FILES[key], { [key]: docs[key] });
}

export const MODULE_TYPE_ORDER = [
  'HULL',
  'SHIELDS',
  'EPS',
  'SUBLIGHT_DRIVE',
  'REACTOR',
  'COMPUTER',
  'ENERGY_WEAPON',
  'TORPEDO_BANK',
  'HYPERDRIVE',
  'SENSORS',
  'SPECIAL',
];
const STATS_FIELDS = ['resourceOnly', 'moduleLevel', 'epsCost'] as const;
/** Class fields the file always carries, in file order (null values included). */
const CLASS_HEAD = ['key', 'name', 'category', 'role'] as const;
const CLASS_BODY = [
  'unlockTechId',
  'buildTimeTicks',
  'cargoCapacity',
  'crewMin',
  'crewMax',
] as const;
const CLASS_STATS = [
  'hullBase',
  'shieldBase',
  'epsBase',
  'batteryBase',
  'shuttleSlots',
  'starterAllowed',
] as const;
const CLASS_FLAGS = [
  'isNpc',
  'isColonizer',
  'colonizerTier',
  'colonizationBuildingId',
] as const;
const CLASS_TAIL = [
  'reactorBase',
  'warpdriveBase',
  'evadeBase',
  'hitChanceBase',
  'sensorRangeBase',
  'torpedoStorageBase',
  'flightEnergyCost',
] as const;

/** Stations carry no build mode and size; the table stores the column defaults for them. */
const isStation = (category: string) => category === 'STATION';
const orNull = <T>(value: T | undefined) => value ?? null;

export async function importClassRumps(
  manager: EntityManager,
  docs: ShipBuildingDocs,
) {
  const rumps = new Map<string, Record<string, unknown>>();
  const rump = (shipClassKey: string) => {
    if (!rumps.has(shipClassKey))
      rumps.set(shipClassKey, {
        shipClassKey,
        fullyLoadedStart: false,
        resourceOnly: false,
      });
    return rumps.get(shipClassKey)!;
  };
  docs.rumpStats.forEach((stats, sortOrder) =>
    Object.assign(rump(stats.shipClassKey), stats, { sortOrder }),
  );
  for (const row of docs.rumpCrewPositions) rump(row.shipClassKey);
  for (const special of docs.rumpSpecials)
    rump(special.shipClassKey).fullyLoadedStart = special.fullyLoadedStart;
  const moduleRules = docs.rumpModuleRules.flatMap((rules) => {
    rump(rules.shipClassKey);
    return Object.entries(rules.moduleRules).map(([moduleType, rule]) => ({
      shipClassKey: rules.shipClassKey,
      moduleType,
      ...rule,
    }));
  });
  await upsert(
    manager,
    'ship_rumps',
    ['shipClassKey'],
    ['sortOrder', ...STATS_FIELDS, 'fullyLoadedStart'],
    [...rumps.values()],
  );
  await manager.query(
    `DELETE FROM "ship_rump_module_rules" m WHERE m."shipClassKey" = ANY($1)
       AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset($2::jsonb) r("shipClassKey" text, "moduleType" text)
                        WHERE r."shipClassKey" = m."shipClassKey" AND r."moduleType" = m."moduleType")`,
    [[...rumps.keys()], JSON.stringify(moduleRules)],
  );
  await upsert(
    manager,
    'ship_rump_module_rules',
    ['shipClassKey', 'moduleType'],
    ['level', 'mandatory', 'min', 'max'],
    moduleRules,
  );

  const positions = docs.rumpCrewPositions.flatMap(
    ({ shipClassKey, positions }) =>
      Object.entries(positions).map(([position, seats]) => ({
        shipClassKey,
        position,
        seats,
      })),
  );
  await manager.query(
    `DELETE FROM ship_rump_crew_positions p WHERE p."shipClassKey" = ANY($1)
      AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset($2::jsonb) r("shipClassKey" text, position text)
        WHERE r."shipClassKey"=p."shipClassKey" AND r.position=p.position)`,
    [[...rumps.keys()], JSON.stringify(positions)],
  );
  await upsert(
    manager,
    'ship_rump_crew_positions',
    ['shipClassKey', 'position'],
    ['seats'],
    positions,
  );
}

/** Writes the documents into the tables; used by the first migration and the seed. */
export async function importShipBuilding(
  manager: EntityManager,
  docs: ShipBuildingDocs,
  classSortStart = 0,
): Promise<void> {
  const classes = docs.shipClasses.map((def, sortOrder) => {
    return {
      ...def,
      buildMode: def.buildMode ?? 'MODULE',
      sizeClass: def.sizeClass ?? 1,
      factionKey: orNull(def.factionKey),
      prestige: orNull(def.prestige),
      shuttleSlots: def.shuttleSlots ?? 0,
      isColonizer: def.isColonizer ?? false,
      hiddenInYard: def.hiddenInYard ?? false,
      fighterYardDesign: def.fighterYardDesign ?? false,
      baseModuleCrew: orNull(def.baseModuleCrew),
      canTransportPopulation: def.canTransportPopulation ?? false,
      allowedBuildingFunctionIds: orNull(def.allowedBuildingFunctionIds),
      stationLocation: orNull(def.station?.location),
      stationBuildLimit: orNull(def.station?.buildLimit),
      stationRequiredWorkbees: orNull(def.station?.requiredWorkbees),
      stationDockCapacity: orNull(def.station?.dockCapacity),
      sortOrder: sortOrder + classSortStart,
    };
  });
  await upsert(
    manager,
    'ship_class_defs',
    ['key'],
    [
      'name',
      'category',
      'role',
      'buildMode',
      'sizeClass',
      'factionKey',
      'unlockTechId',
      'buildTimeTicks',
      'cargoCapacity',
      'crewMin',
      'crewMax',
      'hullBase',
      'shieldBase',
      'epsBase',
      'batteryBase',
      'reactorBase',
      'warpdriveBase',
      'evadeBase',
      'hitChanceBase',
      'sensorRangeBase',
      'torpedoStorageBase',
      'flightEnergyCost',
      'prestige',
      'starterAllowed',
      'isNpc',
      'isColonizer',
      'shuttleSlots',
      'colonizerTier',
      'colonizationBuildingId',
      'hiddenInYard',
      'fighterYardDesign',
      'baseModuleCrew',
      'canTransportPopulation',
      'allowedBuildingFunctionIds',
      'stationLocation',
      'stationBuildLimit',
      'stationRequiredWorkbees',
      'stationDockCapacity',
      'sortOrder',
    ],
    classes,
  );
  await importClassRumps(manager, docs);
  // The factions table may still lack non-player factions (fresh database); ShipClassService resolves them on start.
  await resolveShipClassFactions(manager);

  const costs = docs.shipClasses.flatMap((def) =>
    (def.buildCosts ?? []).map((cost, position) => ({
      shipClassKey: def.key,
      position,
      ...cost,
    })),
  );
  const keys = docs.shipClasses.map((def) => def.key);
  const stationModules = docs.shipClasses.flatMap((def) =>
    (def.station?.specialModuleCommodityIds ?? []).map(
      (commodityId, position) => ({
        shipClassKey: def.key,
        position,
        commodityId,
      }),
    ),
  );
  const currentModules: { shipClassKey: string; commodityId: number }[] =
    await manager.query(
      'SELECT "shipClassKey","commodityId" FROM ship_class_station_modules ORDER BY position',
    );
  const changedModules = keys.filter((key) => {
    const before = currentModules
      .filter((module) => module.shipClassKey === key)
      .map((module) => module.commodityId);
    const after = stationModules
      .filter((module) => module.shipClassKey === key)
      .map((module) => module.commodityId);
    return (
      before.length !== after.length ||
      before.some((id, position) => id !== after[position])
    );
  });
  await manager.query(
    'DELETE FROM ship_class_station_modules WHERE "shipClassKey" = ANY($1)',
    [changedModules],
  );
  await upsert(
    manager,
    'ship_class_station_modules',
    ['shipClassKey', 'position'],
    ['commodityId'],
    stationModules.filter((module) =>
      changedModules.includes(module.shipClassKey),
    ),
  );
  const costRows = `jsonb_to_recordset($1::jsonb) r("shipClassKey" text, "position" int, "commodityId" int, "amount" int)
    JOIN "ship_class_defs" c ON c."key" = r."shipClassKey"`;
  await manager.query(
    `DELETE FROM "ship_class_build_costs" b USING "ship_class_defs" c
      WHERE c."id" = b."shipClassId" AND c."key" = ANY($2)
        AND NOT EXISTS (SELECT 1 FROM ${costRows} WHERE c."id" = b."shipClassId" AND r."position" = b."position")`,
    [JSON.stringify(costs), keys],
  );
  await manager.query(
    `INSERT INTO "ship_class_build_costs" AS t ("shipClassId", "position", "commodityId", "amount")
     SELECT c."id", r."position", r."commodityId", r."amount" FROM ${costRows}
     ON CONFLICT ("shipClassId", "position") DO UPDATE SET "commodityId" = EXCLUDED."commodityId", "amount" = EXCLUDED."amount"
       WHERE (t."commodityId", t."amount") IS DISTINCT FROM (EXCLUDED."commodityId", EXCLUDED."amount")`,
    [JSON.stringify(costs)],
  );

  await importClassLayouts(manager, docs.shipClassSlotRules);
  await importClassHangars(manager, docs.hangarShips);
  await importStandardBuildplans(manager, docs.standardBuildplans ?? []);
}

export async function importClassLayouts(
  manager: EntityManager,
  layouts: ShipClassSlotRuleDef[],
) {
  await upsert(
    manager,
    'ship_class_slot_rules',
    ['shipClassKey'],
    ['layoutKey', 'imageKey'],
    layouts,
  );
  for (const layout of layouts) {
    await manager.query(
      'DELETE FROM ship_class_slots WHERE "shipClassKey"=$1 AND NOT ("slotId" = ANY($2))',
      [layout.shipClassKey, layout.slots.map((slot) => slot.slotId)],
    );
    // A replacement may swap two positions protected by a unique constraint.
    const existing = (await manager.query(
      'SELECT "slotId", "order" FROM ship_class_slots WHERE "shipClassKey"=$1',
      [layout.shipClassKey],
    )) as { slotId: string; order: number }[];
    if (
      existing.some(
        (row) =>
          layout.slots.find((slot) => slot.slotId === row.slotId)?.order !==
          row.order,
      )
    ) {
      await manager.query(
        'UPDATE ship_class_slots SET "order" = -"order" - 1 WHERE "shipClassKey"=$1',
        [layout.shipClassKey],
      );
    }
    await upsert(
      manager,
      'ship_class_slots',
      ['shipClassKey', 'slotId'],
      [
        'moduleCategory',
        'label',
        'anchorX',
        'anchorY',
        'calloutSide',
        'order',
        'required',
      ],
      layout.slots.map((slot) => ({
        ...slot,
        shipClassKey: layout.shipClassKey,
      })),
    );
  }
}

export async function importClassHangars(
  manager: EntityManager,
  hangars: HangarShipDef[],
) {
  await upsert(
    manager,
    'ship_class_hangar',
    ['shipClassKey'],
    [
      'sortOrder',
      'crewRequired',
      'hangarCommodityId',
      'displayName',
      'airfieldFunctionId',
      'startEnergyCost',
      'buildEnergyCost',
      'defaultTorpedoCommodityId',
      'defaultTorpedoAmount',
      'salvageOnly',
    ],
    hangars.map((def, sortOrder) => ({
      ...def,
      sortOrder,
      salvageOnly: def.salvageOnly ?? false,
    })),
  );
  for (const h of hangars) {
    const costs = (['build', 'start'] as const).flatMap((phase) =>
      (phase === 'build' ? h.buildCosts : (h.startCosts ?? [])).map(
        (cost, position) => ({
          ...cost,
          phase,
          position,
          shipClassKey: h.shipClassKey,
        }),
      ),
    );
    await manager.query(
      `DELETE FROM ship_class_hangar_costs WHERE "shipClassKey"=$1 AND
      ((phase='build' AND position >= $2) OR (phase='start' AND position >= $3))`,
      [h.shipClassKey, h.buildCosts.length, h.startCosts?.length ?? 0],
    );
    await upsert(
      manager,
      'ship_class_hangar_costs',
      ['shipClassKey', 'phase', 'position'],
      ['commodityId', 'amount'],
      costs,
    );
    await manager.query(
      'DELETE FROM ship_class_hangar_modules WHERE "shipClassKey"=$1 AND position >= $2',
      [h.shipClassKey, h.defaultModuleCommodityIds.length],
    );
    await upsert(
      manager,
      'ship_class_hangar_modules',
      ['shipClassKey', 'position'],
      ['commodityId'],
      h.defaultModuleCommodityIds.map((commodityId, position) => ({
        commodityId,
        position,
        shipClassKey: h.shipClassKey,
      })),
    );
  }
}

/** `factionId` follows `factionKey` once the faction exists. */
export async function resolveShipClassFactions(
  manager: EntityManager,
): Promise<void> {
  await manager.query(
    `UPDATE "ship_class_defs" c SET "factionId" = f."id" FROM "factions" f
      WHERE f."key" = c."factionKey" AND c."factionId" IS DISTINCT FROM f."id"`,
  );
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Reads the documents back from the tables in file order; the inverse of {@link importShipBuilding}. */
export async function loadShipBuildingDocs(
  manager: EntityManager,
): Promise<ShipBuildingDocs> {
  const rumps: Row[] = await manager.query(
    `SELECT * FROM "ship_rumps" ORDER BY "shipClassKey"`,
  );
  const positions: Row[] = await manager.query(`
    SELECT "shipClassKey", jsonb_object_agg(position, seats) AS positions
    FROM ship_rump_crew_positions GROUP BY "shipClassKey" ORDER BY "shipClassKey"`);
  const rules: Row[] = await manager.query(
    `SELECT * FROM "ship_rump_module_rules" ORDER BY "shipClassKey"`,
  );
  // Rows without sortOrder are retired classes outside the game data (they stay for existing ships).
  const classes: Row[] = await manager.query(
    `SELECT * FROM "ship_class_defs" WHERE "sortOrder" IS NOT NULL ORDER BY "sortOrder"`,
  );
  const costs: Row[] = await manager.query(
    `SELECT b.* FROM "ship_class_build_costs" b ORDER BY b."shipClassId", b."position"`,
  );
  const slotRules: Row[] = await manager.query(
    `SELECT * FROM "ship_class_slot_rules" ORDER BY "shipClassKey"`,
  );
  const slots: Row[] = await manager.query(
    'SELECT * FROM ship_class_slots ORDER BY "order"',
  );
  const hangar: Row[] = await manager.query(
    `SELECT * FROM "ship_class_hangar" ORDER BY "sortOrder"`,
  );

  const hangarCosts: Row[] = await manager.query(
    'SELECT * FROM ship_class_hangar_costs ORDER BY position',
  );
  const hangarModules: Row[] = await manager.query(
    'SELECT * FROM ship_class_hangar_modules ORDER BY position',
  );
  const stationModules: Row[] = await manager.query(
    'SELECT * FROM ship_class_station_modules ORDER BY position',
  );
  const standardBuildplans: StandardBuildplanDef[] =
    await manager.query(`SELECT c.key AS "shipClassKey",p.name,p."moduleSelections"
    FROM admin_ship_buildplans p JOIN ship_class_defs c ON c.id=p."shipClassId"
    WHERE p."isStandard" AND p.variant IS NULL AND c."sortOrder" IS NOT NULL ORDER BY c."sortOrder"`);
  const rulesByRump = new Map<
    string,
    ShipyardRumpModuleRulesDef['moduleRules']
  >();
  rules.sort(
    (a, b) =>
      a.shipClassKey.localeCompare(b.shipClassKey) ||
      MODULE_TYPE_ORDER.indexOf(a.moduleType) -
        MODULE_TYPE_ORDER.indexOf(b.moduleType),
  );
  for (const {
    shipClassKey,
    moduleType,
    level,
    mandatory,
    min,
    max,
  } of rules) {
    if (!rulesByRump.has(shipClassKey)) rulesByRump.set(shipClassKey, {});
    rulesByRump.get(shipClassKey)![
      moduleType as keyof ShipyardRumpModuleRulesDef['moduleRules']
    ] = { level, mandatory, min, max };
  }
  const costsByClass = new Map<
    number,
    Array<{ commodityId: number; amount: number }>
  >();
  for (const { shipClassId, commodityId, amount } of costs) {
    if (!costsByClass.has(shipClassId)) costsByClass.set(shipClassId, []);
    costsByClass.get(shipClassId)!.push({ commodityId, amount });
  }
  const pick = (row: Row, fields: readonly string[]) =>
    Object.fromEntries(fields.map((field) => [field, row[field]]));
  const optional = (field: string, value: unknown) =>
    value === null || value === false ? {} : { [field]: value };

  return {
    standardBuildplans,
    rumpStats: rumps
      .filter((row) => row.moduleLevel !== null)

      .map(
        (row) =>
          ({
            shipClassKey: row.shipClassKey,
            ...pick(row, STATS_FIELDS),
          }) as ShipBuildingDocs['rumpStats'][number],
      ),
    rumpCrewPositions: positions.map(({ shipClassKey, positions }) => ({
      shipClassKey,
      positions,
    })),
    rumpSpecials: rumps
      .filter((row) => row.fullyLoadedStart)
      .map(({ shipClassKey }) => ({ shipClassKey, fullyLoadedStart: true })),
    rumpModuleRules: [...rulesByRump].map(([shipClassKey, moduleRules]) => ({
      shipClassKey,
      moduleRules,
    })),
    shipClasses: classes.map(
      (row) =>
        ({
          ...pick(row, CLASS_HEAD),
          ...(isStation(row.category)
            ? {}
            : { buildMode: row.buildMode, sizeClass: row.sizeClass }),
          factionKey: row.factionKey,
          ...optional(
            'allowedBuildingFunctionIds',
            row.allowedBuildingFunctionIds,
          ),
          ...optional('fighterYardDesign', row.fighterYardDesign),
          ...optional('hiddenInYard', row.hiddenInYard),
          ...pick(row, CLASS_BODY),
          ...optional('baseModuleCrew', row.baseModuleCrew),
          ...pick(row, CLASS_STATS),
          ...optional('canTransportPopulation', row.canTransportPopulation),
          ...pick(row, CLASS_FLAGS),
          ...optional('prestige', row.prestige),
          ...pick(row, CLASS_TAIL),
          buildCosts: costsByClass.get(row.id) ?? [],
          ...(row.stationLocation === null
            ? {}
            : {
                station: {
                  location: row.stationLocation,
                  buildLimit: row.stationBuildLimit,
                  requiredWorkbees: row.stationRequiredWorkbees,
                  dockCapacity: row.stationDockCapacity,
                  specialModuleCommodityIds: stationModules
                    .filter((module) => module.shipClassKey === row.key)
                    .map((module) => module.commodityId),
                },
              }),
        }) as ShipClassYamlDef,
    ),
    shipClassSlotRules: slotRules.map(
      (row) =>
        ({
          ...pick(row, ['shipClassKey', 'layoutKey', 'imageKey']),
          slots: slots
            .filter((slot) => slot.shipClassKey === row.shipClassKey)
            .map(({ shipClassKey: _key, required, ...slot }) => ({
              ...slot,
              ...(required === null ? {} : { required }),
            })),
        }) as ShipClassSlotRuleDef,
    ),
    hangarShips: hangar.map(
      (row) =>
        ({
          ...pick(row, [
            'shipClassKey',
            'crewRequired',
            'hangarCommodityId',
            'displayName',
            'airfieldFunctionId',
            'startEnergyCost',
            'buildEnergyCost',
            'defaultTorpedoCommodityId',
            'defaultTorpedoAmount',
          ]),
          startCosts: hangarCosts
            .filter(
              (cost) =>
                cost.shipClassKey === row.shipClassKey &&
                cost.phase === 'start',
            )
            .map((c) => pick(c, ['commodityId', 'amount'])),
          buildCosts: hangarCosts
            .filter(
              (cost) =>
                cost.shipClassKey === row.shipClassKey &&
                cost.phase === 'build',
            )
            .map((c) => pick(c, ['commodityId', 'amount'])),
          defaultModuleCommodityIds: hangarModules
            .filter((module) => module.shipClassKey === row.shipClassKey)
            .map((module) => module.commodityId),
          ...optional('salvageOnly', row.salvageOnly),
        }) as HangarShipDef,
    ),
  };
}

export const shipBuildingSync: GameDataDomainSync<ShipBuildingDocs> = {
  domain: 'ship_building',
  // ship_class_defs is left out on purpose: tests own their classes, resetDatabase empties and reseeds it.
  tables: [
    'ship_rumps',
    'ship_rump_module_rules',
    'ship_rump_crew_positions',
    'ship_class_slot_rules',
    'ship_class_slots',
    'ship_class_hangar',
    'ship_class_hangar_costs',
    'ship_class_hangar_modules',
    'ship_class_station_modules',
  ],
  import: importShipBuilding,
  read: loadShipBuildingDocs,
  export: async (yamlRoot, data) => writeShipBuildingYaml(yamlRoot, data),
};
