import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  COMMODITY_ID_ARRAY_FIELDS, COMMODITY_ID_FIELDS, FABRICATION_SOURCE_FIELDS,
  LEGACY_FABRICATION_GROUPS, legacyFabricationType, remapCommodityJson,
} from './support/fabrication-values-v1';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

export class ExplicitFabricationValues20261227090000 implements MigrationInterface {
  name = 'ExplicitFabricationValues1798362000000';
  async up(runner: QueryRunner): Promise<void> {
    const map = JSON.parse(readFileSync(join(__dirname, 'support/fabrication-commodity-ids-v1.json'), 'utf8')) as Record<string, number>;
    const targets = Object.values(map);
    if (targets.length !== 179 || new Set(targets).size !== targets.length || targets.some(id => !Number.isInteger(id) || id < 1))
      throw new Error('Invalid frozen fabrication commodity mapping');
    const columns: { table: string; column: string; type: string }[] = await runner.query(`
      SELECT table_name AS "table", column_name AS "column", udt_name AS "type"
      FROM information_schema.columns WHERE table_schema=current_schema()
        AND udt_name IN ('int4','int8','_int4','jsonb','json') ORDER BY table_name,column_name
    `);
    const references = columns.filter(c => c.type === 'jsonb' || c.type === 'json'
      || COMMODITY_ID_FIELDS.has(c.column) || COMMODITY_ID_ARRAY_FIELDS.has(c.column));
    const tables = [...new Set(['module_defs', 'fabrication_items', 'module_stats', ...references.map(c => c.table)])].sort();
    await runner.query(`LOCK TABLE ${tables.map(quote).join(', ')} IN ACCESS EXCLUSIVE MODE`);
    // Refuse a partially migrated or colliding game state before changing anything.
    for (const c of references) {
      const table = quote(c.table), column = quote(c.column);
      if (c.type === 'int4' || c.type === 'int8' || c.type === '_int4') {
        const predicate = c.type === '_int4' ? `${column} && $1::int[]` : `${column}=ANY($1::int[])`;
        if ((await runner.query(`SELECT 1 FROM ${table} WHERE ${predicate} LIMIT 1`, [targets])).length)
          throw new Error(`SWU commodity target already used: ${c.table}.${c.column}`);
      } else {
        const targetProbe = Object.fromEntries(targets.map(id => [id, -1]));
        const rows = await runner.query(`SELECT ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL`);
        if (rows.some((r: Row) => !isDeepStrictEqual(r.value, remapCommodityJson(r.value, targetProbe, c.column))))
          throw new Error(`SWU commodity target already used: ${c.table}.${c.column}`);
      }
    }
    const items: Row[] = await runner.query('SELECT * FROM fabrication_items ORDER BY "sortOrder"');
    const stats: Row[] = await runner.query('SELECT * FROM module_stats ORDER BY "sortOrder"');
    const outputs = new Map<number, Row>();
    for (const row of items) {
      const item = { ...row, ...row.options };
      const stat = stats.find(s => s.outputCommodityId === row.outputCommodityId);
      if (stat && item.moduleLevel != null && item.moduleLevel !== stat.level)
        throw new Error(`Conflicting module levels for ${row.itemKey}`);
      const shipyardType = legacyFabricationType(item);
      const moduleLevel = stat?.level ?? item.moduleLevel ?? null;
      if (item.moduleType && (!shipyardType || !moduleLevel))
        throw new Error(`Incomplete module classification for ${row.itemKey}`);
      outputs.set(row.outputCommodityId, {
        outputCommodityId: row.outputCommodityId, moduleLevel,
        shipyardType, shipyardGroup: item.shipyardGroup ?? (shipyardType ? LEGACY_FABRICATION_GROUPS[shipyardType] : null),
      });
    }
    for (const stat of stats) {
      if (outputs.has(stat.outputCommodityId)) continue;
      // The six retired polar shield statistics are retained without inventing recipes.
      if (![11201,11202,11203,11204,11205,11206].includes(stat.outputCommodityId))
        throw new Error(`Unclassified standalone module statistic ${stat.outputCommodityId}`);
      outputs.set(stat.outputCommodityId, { outputCommodityId: stat.outputCommodityId, moduleLevel: stat.level,
        shipyardType: 'SHIELDS', shipyardGroup: 'DEFENSE_SYSTEMS' });
    }
    for (const id of outputs.keys()) if (map[id] === undefined)
      throw new Error(`Fabrication output missing from frozen commodity manifest: ${id}`);
    // All scalar, array and structured references use the same one-to-one mapping.
    for (const c of references) {
      const table = quote(c.table), column = quote(c.column);
      if (c.type === 'int4' || c.type === 'int8') {
        await runner.query(`UPDATE ${table} SET ${column}=($1::jsonb->>${column}::text)::int WHERE $1::jsonb ? ${column}::text`, [JSON.stringify(map)]);
      } else if (c.type === '_int4') {
        await runner.query(`UPDATE ${table} SET ${column}=ARRAY(
          SELECT COALESCE(($1::jsonb->>v::text)::int,v) FROM unnest(${column}) WITH ORDINALITY a(v,n) ORDER BY n
        ) WHERE ${column} && $2::int[]`, [JSON.stringify(map), Object.keys(map).map(Number)]);
      } else {
        const rows = await runner.query(`SELECT ctid::text AS tid, ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL`);
        for (const row of rows) {
          const next = remapCommodityJson(row.value, map, c.column);
          if (!isDeepStrictEqual(next, row.value))
            await runner.query(`UPDATE ${table} SET ${column}=$1::${c.type} WHERE ctid=$2::tid`, [JSON.stringify(next), row.tid]);
        }
      }
    }
    await runner.query(`CREATE TABLE fabrication_outputs (
      "outputCommodityId" int PRIMARY KEY,
      "moduleLevel" int CHECK ("moduleLevel" BETWEEN 1 AND 10),
      "shipyardType" text CHECK ("shipyardType" IN ('HULL','SHIELDS','COMPUTER','SUBLIGHT_DRIVE','SENSORS','HYPERDRIVE','REACTOR','EPS','ENERGY_WEAPON','TORPEDO_BANK','SPECIAL')),
      "shipyardGroup" text CHECK ("shipyardGroup" IN ('CORE_SYSTEMS','OFFENSE_SYSTEMS','DEFENSE_SYSTEMS')),
      CHECK (("shipyardType" IS NULL) = ("shipyardGroup" IS NULL)),
      CHECK ("shipyardType" IS NULL OR "moduleLevel" IS NOT NULL)
    )`);
    await runner.query(`INSERT INTO fabrication_outputs SELECT * FROM jsonb_populate_recordset(NULL::fabrication_outputs,$1::jsonb)`,
      [JSON.stringify([...outputs.values()].map(row => ({ ...row, outputCommodityId: map[row.outputCommodityId] })))]);
    await runner.query(`UPDATE fabrication_items SET options=options-$1::text[]`,
      [[...FABRICATION_SOURCE_FIELDS, 'moduleLevel', 'shipyardType', 'shipyardGroup']]);
    await runner.query(`ALTER TABLE module_stats DROP COLUMN "stuModuleId", DROP COLUMN "stuName",
      DROP COLUMN level, DROP COLUMN type, DROP COLUMN source;
      ALTER TABLE fabrication_items ADD CONSTRAINT fabrication_items_output_fk FOREIGN KEY ("outputCommodityId") REFERENCES fabrication_outputs("outputCommodityId");
      ALTER TABLE module_stats ADD CONSTRAINT module_stats_output_fk FOREIGN KEY ("outputCommodityId") REFERENCES fabrication_outputs("outputCommodityId")`);
    // Audit identities are numeric only for module-statistic entries; other entity keys are untouched.
    await runner.query(`UPDATE game_data_changes SET "entityKey"=$1::jsonb->>"entityKey"
      WHERE domain='module_stats' AND $1::jsonb ? "entityKey"`, [JSON.stringify(map)]);
  }

  async down(): Promise<void> {
    throw new Error('Restore the pre-migration backup together with the previous catalog and assets');
  }
}
