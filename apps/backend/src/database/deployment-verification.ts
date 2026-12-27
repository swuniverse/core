import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { DataSource } from 'typeorm';
import { GameDataService } from '../modules/game-data/game-data.service';
import { captureGameDataSnapshot } from '../modules/game-data/game-data-snapshot';
import { COMMODITY_ID_FIELDS, COMMODITY_ID_ARRAY_FIELDS } from './migrations/support/fabrication-values-v1';
import identities from './migrations/support/swu-catalog-ids.json';
import { verifyRegisteredMigrations } from './production-startup';
import { REMOVED_RESEARCH_TECH_IDS } from './migrations/support/retired-research-v1';
import { DOME_TERRAIN_TILES } from './migrations/20270105090000-clear-domes-off-dome-terrain';
import { REMOVED_MODULES } from './migrations/20270118090000-remove-unbuildable-modules';

// Only reference fields and explicitly removed diagnostic columns may change.
const references = new Set([
  ...COMMODITY_ID_FIELDS, ...COMMODITY_ID_ARRAY_FIELDS,
  'commodityId', 'outputCommodityId', 'torpedoTypeId', 'techId', 'targetTechId',
  'buildingId', 'fromBuildingId', 'toBuildingId', 'colonyClassId', 'fieldType',
  'terrainTileId', 'terraformingId', 'terraformingTargetType', 'fieldTypeCatalogId',
  'lastCombatReport', 'lastCombatReportId',
  'buildingFunctionId', 'airfieldFunctionId', 'fromBuildingId', 'toBuildingId',
  'alternateBuildingId', 'upgradeId', 'rumpId', 'shipRumpId',
  'classId', 'originalClassId', 'fieldTypeId',
]);
const liveTables = [
  'users', 'colonies', 'spacecraft', 'colony_fields', 'planet_fields',
  'colony_storage', 'cargo_items', 'trade_account_storage',
  'research', 'research_reward_grant', 'colony_ship_build_queue',
  'colony_fabrication_queue', 'station_construction', 'station_ship_repair',
  'colony_crew_training_queue',
  'spacecraft_modules', 'colony_ship_buildplans',
  'celestial_objects', 'star_systems', 'space_locations', 'galaxy_fields', 'system_fields',
  'crew', 'crew_assignments',
];
export type DeploymentState = Record<string, Record<string, unknown>[]>;
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]),
  );
  return value;
}
function sorted(rows: Record<string, unknown>[]) {
  return rows.map(row => stable(row) as Record<string, unknown>)
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

/** Private evidence contains complete projected rows; never print it to public logs. */
export async function captureDeploymentState(db: DataSource, includeReferences = false): Promise<DeploymentState> {
  return db.transaction('REPEATABLE READ', async manager => {
    await manager.query('SET TRANSACTION READ ONLY');
    const result: DeploymentState = {};
    for (const table of liveTables) {
      const [{ present }] = await manager.query('SELECT to_regclass($1) IS NOT NULL AS present', [table]);
      if (!present) continue;
      const rows: { row: Record<string, unknown> }[] = await manager.query('SELECT to_jsonb(r) AS row FROM ' + quote(table) + ' r');
      if (table === 'research') {
        const [{ archived }] = await manager.query("SELECT to_regclass('retired_research_records') IS NOT NULL AS archived");
        if (archived) rows.push(...await manager.query('SELECT record AS row FROM retired_research_records'));
      }
      result[table] = sorted(rows.filter(({ row }) =>
        // Only the explicitly approved obsolete research is outside preservation checks.
        table !== 'research' || !REMOVED_RESEARCH_TECH_IDS.some(id => id === Number(row.techId)),
      ).map(({ row }) =>
        includeReferences ? row : stripReferences(stripApprovedRepairs(table, row)) as Record<string, unknown>,
      ));
    }
    return result;
  });
}

/** Only domes off dome terrain may be cleared (ClearDomesOffDomeTerrain); domes on dome terrain stay checked. */
function stripApprovedRepairs(table: string, row: Record<string, unknown>): Record<string, unknown> {
  if (table !== 'colony_fields' || DOME_TERRAIN_TILES.includes(row.terrainTileId as string)) return row;
  const { hasDome: _hasDome, domeFinishesAt: _domeFinishesAt, ...rest } = row;
  return rest;
}

function stripReferences(value: unknown, field = '', moduleSnapshot = false): unknown {
  const inModuleSnapshot = moduleSnapshot || ['moduleTypes', 'buildSnapshot', 'retrofitSnapshot'].includes(field);
  if (inModuleSnapshot || ['moduleType', 'moduleName'].includes(field))
    if (value === 'Hyperraumfeldscanner') return 'Subraumfeldsensoren';
  if (Array.isArray(value)) return value.map(entry => stripReferences(entry, '', inModuleSnapshot));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !references.has(key)).map(([key, content]) => [
      ['storageAmounts', 'commodityAmounts', 'costsByCommodity'].includes(field)
        ? String((identities.commodity.map as Record<string, number>)[key] ?? key) : key,
      stripReferences(content, key, inModuleSnapshot),
    ]));
  return value;
}

export function deploymentStateHash(state: DeploymentState): string {
  return createHash('sha256').update(JSON.stringify(stable(state))).digest('hex');
}

export function compareDeploymentState(before: DeploymentState, after: DeploymentState): void {
  for (const [table, rows] of Object.entries(before)) {
    // Only modules nobody could build may be replaced or removed (RemoveUnbuildableModules); all others stay checked.
    const approved = new Set(table === 'spacecraft_modules'
      ? rows.filter(row => REMOVED_MODULES.includes(row.moduleType as string)).map(row => row.id) : []);
    const expected = rows.filter(row => !approved.has(row.id));
    const actual = after[table]?.filter(row => !approved.has(row.id));
    if (!actual || expected.length !== actual.length)
      throw new Error('Spielstandsanzahl verändert: ' + table);
    // Added schema columns are permitted; values of every pre-existing projected column are retained.
    const fields = new Set(expected.flatMap(row => Object.keys(row)));
    const projected = sorted(actual.map(row => Object.fromEntries(
      Object.entries(row).filter(([key]) => fields.has(key)),
    )));
    if (!isDeepStrictEqual(sorted(expected), projected))
      throw new Error('Spielzustand oder Warenmenge verändert: ' + table);
  }
}

export async function verifyDeploymentCatalog(db: DataSource): Promise<string> {
  await verifyRegisteredMigrations(db);
  const [{ count }] = await db.query(
    'SELECT count(*)::int AS count FROM research WHERE "techId"=ANY($1::int[])',
    [REMOVED_RESEARCH_TECH_IDS],
  );
  if (count) throw new Error('Ausdrücklich entfernte Altforschung ist noch im aktiven Bestand');
  const unvalidated = await db.query("SELECT conname FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated");
  if (unvalidated.length) throw new Error('Ungeprüfte Datenbankconstraints');
  const snapshot = await captureGameDataSnapshot(db.manager);
  await new GameDataService(db).onModuleInit();
  return createHash('sha256').update(JSON.stringify(stable(snapshot))).digest('hex');
}
