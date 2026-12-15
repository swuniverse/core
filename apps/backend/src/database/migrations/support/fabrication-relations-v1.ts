import type { EntityManager, QueryRunner } from 'typeorm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogQuote as q } from './catalog-relations-v1';
export const MODULE_PUBLIC_FIELDS = [
  'baseHullPoints',
  'baseSensorRange',
  'baseCargoCapacity',
  'baseCrewCapacity',
  'baseSpeed',
  'canSurfaceScan',
  'hyperdriveRating',
  'baseEvadeChance',
  'baseWarpdriveCapacity',
  'baseEpsCapacity',
  'baseBatteryCapacity',
  'baseReactorOutput',
];
export const MODULE_SECRET_FIELDS = [
  'baseDamage',
  'baseShieldStrength',
  'tibannaConsumption',
  'projectileResistances',
  'shieldFamily',
  'torpedoStorageBonus',
  'shuttleLaunchCapacity',
  'weaponFamily',
  'projectileDamageMultiplier',
];
export const MODULE_COST_FIELDS = [
  'credits',
  'durastahl',
  'kyberKristalle',
  'tibannaGas',
  'beskar',
  'kristallinesSilizium',
  'energiemodule',
  'buildTime',
];
export const ITEM_OPTION_FIELDS = [
  'moduleCategory',
  'fabricationCategory',
  'moduleClass',
  'moduleTier',
  'researchId',
  'researchRequired',
  'faction',
  'energyCost',
  'populationCost',
];
const type = (name: string) =>
  ['projectileResistances'].includes(name)
    ? 'jsonb'
    : [
          'shieldFamily',
          'weaponFamily',
          'moduleCategory',
          'fabricationCategory',
          'researchRequired',
          'faction',
        ].includes(name)
      ? 'text'
      : name === 'canSurfaceScan'
        ? 'boolean'
        : ['hyperdriveRating', 'projectileDamageMultiplier'].includes(name)
          ? 'double precision'
          : 'integer';
export const FABRICATION_RELATION_TABLES = [
  'module_public_values',
  'module_secret_values',
  'module_costs',
  'module_research_labels',
  'fabrication_item_options',
  'fabrication_item_functions',
  'fabrication_item_allowed_classes',
  'fabrication_item_research_requirements',
];
export async function normalizeFabricationRelations(
  runner: QueryRunner,
): Promise<void> {
  for (const [table, fields] of [
    ['module_public_values', MODULE_PUBLIC_FIELDS],
    ['module_secret_values', MODULE_SECRET_FIELDS],
    ['module_costs', MODULE_COST_FIELDS],
  ] as [string, string[]][]) {
    await runner.query(
      `CREATE TABLE ${q(table)} (name text PRIMARY KEY REFERENCES module_defs(name) ON DELETE CASCADE,${fields.map((f) => `${q(f)} ${type(f)}`).join(',')})`,
    );
    const source =
      table === 'module_public_values'
        ? 'public'
        : table === 'module_secret_values'
          ? 'secret'
          : 'costs';
    await runner.query(
      `INSERT INTO ${q(table)} SELECT (jsonb_populate_record(NULL::${q(table)},${q(source)}||jsonb_build_object('name',name))).* FROM module_defs`,
    );
  }
  await runner.query(
    'CREATE TABLE module_research_labels(name text PRIMARY KEY REFERENCES module_defs(name) ON DELETE CASCADE, label text NOT NULL, level integer NOT NULL CHECK(level>0))',
  );
  await runner.query(
    `INSERT INTO module_research_labels SELECT name,research->>'name',(research->>'level')::int FROM module_defs WHERE research IS NOT NULL AND research<>'null'::jsonb`,
  );
  await runner.query(
    `CREATE TABLE fabrication_item_options("itemKey" text PRIMARY KEY REFERENCES fabrication_items("itemKey") ON DELETE CASCADE,${ITEM_OPTION_FIELDS.flatMap((f) => [`${q(f)} ${type(f)}`, `${q(f + 'Present')} boolean NOT NULL`]).join(',')},"allowedClassesPresent" boolean NOT NULL,"researchRequirementsPresent" boolean NOT NULL)`,
  );
  await runner.query(`CREATE TABLE fabrication_item_functions("itemKey" text REFERENCES fabrication_items("itemKey") ON DELETE CASCADE,position integer NOT NULL,"functionId" integer NOT NULL REFERENCES building_function_defs(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,PRIMARY KEY("itemKey",position));
    CREATE TABLE fabrication_item_allowed_classes("itemKey" text REFERENCES fabrication_items("itemKey") ON DELETE CASCADE,position integer NOT NULL,"shipClassKey" text NOT NULL REFERENCES ship_class_defs(key) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,PRIMARY KEY("itemKey",position));
    CREATE TABLE fabrication_item_research_requirements("itemKey" text REFERENCES fabrication_items("itemKey") ON DELETE CASCADE,position integer NOT NULL,faction text NOT NULL,"techId" integer NOT NULL,FOREIGN KEY("techId",faction) REFERENCES tech_defs(id,faction) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,PRIMARY KEY("itemKey",position))`);
  const mappings = JSON.parse(
    readFileSync(join(__dirname, 'swu-catalog-ids.json'), 'utf8'),
  ) as Record<string, { map: Record<string, number> }>;
  const rows: {
    itemKey: string;
    options: Record<string, unknown>;
    buildingFunctionIds: number[];
  }[] = await runner.query(
    'SELECT "itemKey",options,"buildingFunctionIds" FROM fabrication_items',
  );
  for (const row of rows) {
    const value: Record<string, unknown> = { itemKey: row.itemKey };
    const ref = row.options.researchId;
    const req = ref
      ? Object.entries(mappings.technology.map)
          .filter(
            ([key]) =>
              key.split('/')[1] === String(ref) &&
              (!row.options.faction ||
                key.split('/')[0] === row.options.faction),
          )
          .map(([key, techId]) => ({ faction: key.split('/')[0], techId }))
      : [];
    for (const field of ITEM_OPTION_FIELDS) {
      value[field] =
        field === 'researchId' && req.length
          ? req.length === 1
            ? req[0].techId
            : null
          : (row.options[field] ?? null);
      value[field + 'Present'] = Object.hasOwn(row.options, field);
    }
    value.allowedClassesPresent = Object.hasOwn(
      row.options,
      'allowedShipClassKeys',
    );
    value.researchRequirementsPresent = req.length > 1;
    await runner.query(
      `INSERT INTO fabrication_item_options SELECT * FROM jsonb_populate_record(NULL::fabrication_item_options,$1::jsonb)`,
      [JSON.stringify(value)],
    );
    for (const [position, functionId] of row.buildingFunctionIds.entries())
      await runner.query(
        'INSERT INTO fabrication_item_functions VALUES($1,$2,$3)',
        [row.itemKey, position, functionId],
      );
    for (const [position, shipClassKey] of (
      (row.options.allowedShipClassKeys ?? []) as string[]
    ).entries())
      await runner.query(
        'INSERT INTO fabrication_item_allowed_classes VALUES($1,$2,$3)',
        [row.itemKey, position, shipClassKey],
      );
    for (const [position, r] of (req.length > 1 ? req : []).entries())
      await runner.query(
        'INSERT INTO fabrication_item_research_requirements VALUES($1,$2,$3,$4)',
        [row.itemKey, position, r.faction, r.techId],
      );
  }
  await runner.query(
    'ALTER TABLE fabrication_item_options ADD FOREIGN KEY ("researchId") REFERENCES tech_defs(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED',
  );
  await runner.query(
    'ALTER TABLE module_defs DROP COLUMN public,DROP COLUMN secret,DROP COLUMN costs,DROP COLUMN research; ALTER TABLE fabrication_items DROP COLUMN options,DROP COLUMN "buildingFunctionIds"',
  );
}
export async function readItemOptions(
  manager: Pick<EntityManager, 'query'>,
): Promise<Map<string, Record<string, unknown>>> {
  const [rows, functions, classes, requirements] = [
    await manager.query('SELECT * FROM fabrication_item_options'),
    await manager.query(
      'SELECT * FROM fabrication_item_functions ORDER BY position',
    ),
    await manager.query(
      'SELECT * FROM fabrication_item_allowed_classes ORDER BY position',
    ),
    await manager.query(
      'SELECT * FROM fabrication_item_research_requirements ORDER BY position',
    ),
  ] as Record<string, unknown>[][];
  return new Map(
    rows.map((row) => {
      const itemKey = String(row.itemKey),
        value: Record<string, unknown> = {};
      for (const field of ITEM_OPTION_FIELDS)
        if (row[field + 'Present']) value[field] = row[field];
      value.buildingFunctionIds = functions
        .filter((r) => r.itemKey === itemKey)
        .map((r) => r.functionId);
      if (row.allowedClassesPresent)
        value.allowedShipClassKeys = classes
          .filter((r) => r.itemKey === itemKey)
          .map((r) => r.shipClassKey);
      if (row.researchRequirementsPresent)
        value.researchRequirements = requirements
          .filter((r) => r.itemKey === itemKey)
          .map((r) => ({ faction: r.faction, techId: r.techId }));
      return [itemKey, value];
    }),
  );
}
