import {
  MODULE_PUBLIC_FIELDS as MODULE_PUBLIC_FIELDS_V1,
  MODULE_SECRET_FIELDS as MODULE_SECRET_FIELDS_V1,
  MODULE_COST_FIELDS,
  ITEM_OPTION_FIELDS,
  FABRICATION_RELATION_TABLES,
  readItemOptions,
} from '../../database/migrations/support/fabrication-relations-v1';
import type { EntityManager } from 'typeorm';
import type { GameDataDomainSync } from './game-data-sync';
import type {
  FabricationItemDef,
  ModuleDef,
  ShipyardModuleStatsDef,
} from './game-data.service';
import { upsert } from './game-data-upsert';
import { writeGameDataYaml } from './game-data-yaml';
import { isDeepStrictEqual } from 'node:util';

/** The first normalized fields plus those later migrations added; the V1 lists belong to their migration. */
const MODULE_PUBLIC_FIELDS = [...MODULE_PUBLIC_FIELDS_V1, 'reactorLoad'];
const MODULE_SECRET_FIELDS = [...MODULE_SECRET_FIELDS_V1, 'fighterHitFactor', 'shieldDamageFactor', 'hullDamageFactor'];

const files = [
  'weapons',
  'shields',
  'engines',
  'hull',
  'sensors',
  'computer',
  'cargo',
  'life-support',
  'tractor-beam',
  'hyperdrive',
  'special',
];
const itemsFile = 'fabrication/fabrication-items.yaml';
const statsFile = 'fabrication/module-stats.yaml';

export interface FabricationDocs {
  modules: Map<string, ModuleDef[]>;
  fabricationItems: FabricationItemDef[];
  moduleStats: ShipyardModuleStatsDef[];
}

export async function saveFabrication(
  manager: EntityManager,
  docs: FabricationDocs,
) {
  const outputs = new Map<number, object>();
  const output = (
    outputCommodityId: number,
    moduleLevel: number | null | undefined,
    shipyardType: string | null | undefined,
    shipyardGroup: string | null | undefined,
  ) => {
    const row = { outputCommodityId, moduleLevel, shipyardType, shipyardGroup };
    if (Object.values(row).some((value) => value === undefined))
      throw new Error(
        `Incomplete explicit fabrication output ${outputCommodityId}`,
      );
    const previous = outputs.get(outputCommodityId);
    if (previous && !isDeepStrictEqual(previous, row))
      throw new Error(`Conflicting fabrication output ${outputCommodityId}`);
    outputs.set(outputCommodityId, row);
  };
  for (const item of docs.fabricationItems)
    output(
      item.outputCommodityId,
      item.moduleLevel,
      item.shipyardType,
      item.shipyardGroup,
    );
  for (const stats of docs.moduleStats)
    output(
      stats.outputCommodityId,
      stats.level,
      stats.shipyardType,
      stats.shipyardGroup,
    );
  await upsert(
    manager,
    'fabrication_outputs',
    ['outputCommodityId'],
    ['moduleLevel', 'shipyardType', 'shipyardGroup'],
    [...outputs.values()],
  );
  await upsert(
    manager,
    'module_defs',
    ['name'],
    ['description', 'category', 'maxLevel', 'specialAbility', 'fileKey', 'sortOrder'],
    [...docs.modules].flatMap(([fileKey, rows]) =>
      rows.map((row, sortOrder) => ({ ...row, fileKey, sortOrder })),
    ),
  );

  const definitions = [...docs.modules.values()].flat();
  for (const [table, field, columns] of [
    ['module_public_values', 'public', MODULE_PUBLIC_FIELDS],
    ['module_secret_values', 'secret', MODULE_SECRET_FIELDS],
    ['module_costs', 'costs', MODULE_COST_FIELDS],
  ] as const) {
    await upsert(
      manager,
      table,
      ['name'],
      [...columns],
      definitions.map((def) => ({
        name: def.name,
        ...Object.fromEntries(
          columns.map((key) => [key, Reflect.get(def[field], key) ?? null]),
        ),
      })),
    );
  }
  for (const def of definitions) {
    if (def.research)
      await upsert(
        manager,
        'module_research_labels',
        ['name'],
        ['label', 'level'],
        [
          {
            name: def.name,
            label: def.research.name,
            level: def.research.level,
          },
        ],
      );
    else
      await manager.query('DELETE FROM module_research_labels WHERE name=$1', [
        def.name,
      ]);
  }
  const items = docs.fabricationItems.map((item, sortOrder) => {
    const {
      itemKey,
      queueType,
      displayName,
      outputCommodityId,
      outputAmount,
      durationSeconds,
      moduleType,
      costs,
      ...options
    } = item;
    delete options.moduleLevel;
    delete options.shipyardType;
    delete options.shipyardGroup;
    return {
      itemKey,
      queueType,
      displayName,
      outputCommodityId,
      outputAmount,
      durationSeconds,
      moduleType,
      sortOrder,
      costCount: costs.length,
    };
  });
  await upsert(
    manager,
    'fabrication_items',
    ['itemKey'],
    [
      'queueType',
      'displayName',
      'outputCommodityId',
      'outputAmount',
      'durationSeconds',
      'moduleType',
      'sortOrder',
    ],
    items,
  );
  await upsert(
    manager,
    'fabrication_item_options',
    ['itemKey'],
    [
      ...ITEM_OPTION_FIELDS.flatMap((key) => [key, key + 'Present']),
      'allowedClassesPresent',
      'researchRequirementsPresent',
    ],
    docs.fabricationItems.map((item) => ({
      itemKey: item.itemKey,
      ...Object.fromEntries(
        ITEM_OPTION_FIELDS.flatMap((key) => [
          [key, Reflect.get(item, key) ?? null],
          [key + 'Present', Object.hasOwn(item, key)],
        ]),
      ),
      allowedClassesPresent: Object.hasOwn(item, 'allowedShipClassKeys'),
      researchRequirementsPresent: Object.hasOwn(item, 'researchRequirements'),
    })),
  );
  for (const item of docs.fabricationItems) {
    for (const [table, count] of [
      ['fabrication_item_functions', item.buildingFunctionIds.length],
      [
        'fabrication_item_allowed_classes',
        item.allowedShipClassKeys?.length ?? 0,
      ],
      [
        'fabrication_item_research_requirements',
        item.researchRequirements?.length ?? 0,
      ],
    ] as const)
      await manager.query(
        `DELETE FROM ${table} WHERE "itemKey"=$1 AND position >=$2`,
        [item.itemKey, count],
      );
    await upsert(
      manager,
      'fabrication_item_functions',
      ['itemKey', 'position'],
      ['functionId'],
      item.buildingFunctionIds.map((functionId, position) => ({
        itemKey: item.itemKey,
        position,
        functionId,
      })),
    );
    await upsert(
      manager,
      'fabrication_item_allowed_classes',
      ['itemKey', 'position'],
      ['shipClassKey'],
      (item.allowedShipClassKeys ?? []).map((shipClassKey, position) => ({
        itemKey: item.itemKey,
        position,
        shipClassKey,
      })),
    );
    await upsert(
      manager,
      'fabrication_item_research_requirements',
      ['itemKey', 'position'],
      ['faction', 'techId'],
      (item.researchRequirements ?? []).map((row, position) => ({
        ...row,
        itemKey: item.itemKey,
        position,
      })),
    );
  }
  await manager.query(
    `DELETE FROM fabrication_item_costs c
    USING jsonb_to_recordset($1::jsonb) i("itemKey" text, "costCount" int)
    WHERE c."itemKey" = i."itemKey" AND c.position >= i."costCount"`,
    [JSON.stringify(items)],
  );
  await upsert(
    manager,
    'fabrication_item_costs',
    ['itemKey', 'position'],
    ['commodityId', 'amount'],
    docs.fabricationItems.flatMap(({ itemKey, costs }) =>
      costs.map((cost, position) => ({ ...cost, itemKey, position })),
    ),
  );
  await upsert(
    manager,
    'module_stats',
    ['outputCommodityId'],
    [
      'upgradeFactor',
      'downgradeFactor',
      'crew',
      'energyCost',
      'defaultFactor',
      'factionId',
      'systemType',
      'npcCommodity',
      'bound',
      'sortOrder',
    ],
    docs.moduleStats.map((row, sortOrder) => ({ ...row, sortOrder })),
  );
}

export async function loadFabricationDocs(
  manager: EntityManager,
): Promise<FabricationDocs> {
  const modules = new Map<string, ModuleDef[]>(files.map((file) => [file, []]));
  const rows: { fileKey: string; definition: ModuleDef }[] =
    await manager.query(
      `SELECT "fileKey", (to_jsonb(m) - 'fileKey' - 'sortOrder' - 'specialAbility')
        || jsonb_strip_nulls(jsonb_build_object('specialAbility', m."specialAbility")) || jsonb_build_object(
        'public',jsonb_strip_nulls(to_jsonb(p)-'name'),
        'secret',jsonb_strip_nulls(to_jsonb(s)-'name'),
        'costs',jsonb_strip_nulls(to_jsonb(c)-'name'),
        'research',CASE WHEN r.name IS NULL THEN NULL ELSE jsonb_build_object('name',r.label,'level',r.level) END
      ) AS definition FROM module_defs m JOIN module_public_values p USING(name) JOIN module_secret_values s USING(name) JOIN module_costs c USING(name) LEFT JOIN module_research_labels r USING(name) ORDER BY "sortOrder"`,
    );
  for (const { fileKey, definition } of rows) {
    const group = modules.get(fileKey);
    if (!group) throw new Error(`Unbekannte Moduldatei: ${fileKey}`);
    group.push(definition);
  }
  const items: { item: FabricationItemDef }[] = await manager.query(`
    SELECT (to_jsonb(i) - 'sortOrder' - 'moduleType')
      || jsonb_strip_nulls(jsonb_build_object('moduleType', i."moduleType"))
      || jsonb_build_object('moduleLevel', o."moduleLevel", 'shipyardType', o."shipyardType", 'shipyardGroup', o."shipyardGroup")
      || jsonb_build_object('costs', COALESCE((
        SELECT jsonb_agg(to_jsonb(c) - 'itemKey' - 'position' ORDER BY c.position)
        FROM fabrication_item_costs c WHERE c."itemKey" = i."itemKey"
      ), '[]'::jsonb)) AS item
    FROM fabrication_items i JOIN fabrication_outputs o USING ("outputCommodityId") ORDER BY i."sortOrder"`);
  const stats: { stats: ShipyardModuleStatsDef }[] = await manager.query(`
    SELECT (to_jsonb(s) - 'sortOrder' - 'npcCommodity' - 'bound')
      || jsonb_strip_nulls(jsonb_build_object('npcCommodity', s."npcCommodity", 'bound', s.bound))
      || jsonb_build_object('level', o."moduleLevel", 'shipyardType', o."shipyardType", 'shipyardGroup', o."shipyardGroup") AS stats
    FROM module_stats s JOIN fabrication_outputs o USING ("outputCommodityId") ORDER BY s."sortOrder"`);
  const options = await readItemOptions(manager);
  return {
    modules,
    fabricationItems: items.map((r) => ({
      ...r.item,
      ...options.get(r.item.itemKey),
    })),
    moduleStats: stats.map((r) => r.stats),
  };
}

type FabricationSnapshot = Omit<FabricationDocs, 'modules'> & {
  modules: Record<string, ModuleDef[]>;
};

export const fabricationSync: GameDataDomainSync<FabricationSnapshot> = {
  domain: 'fabrication',
  tables: [
    ...FABRICATION_RELATION_TABLES,
    'module_defs',
    'fabrication_outputs',
    'fabrication_items',
    'fabrication_item_costs',
    'module_stats',
  ],
  import: async (manager, docs) =>
    saveFabrication(manager, {
      ...docs,
      modules: new Map(Object.entries(docs.modules)),
    }),
  async read(manager) {
    const docs = await loadFabricationDocs(manager);
    return { ...docs, modules: Object.fromEntries(docs.modules) };
  },
  async export(root, docs) {
    for (const [file, modules] of Object.entries(docs.modules))
      writeGameDataYaml(root, `modules/${file}.yaml`, { modules });
    writeGameDataYaml(root, itemsFile, {
      fabricationItems: docs.fabricationItems,
    });
    writeGameDataYaml(root, statsFile, { moduleStats: docs.moduleStats });
  },
};
