import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { QueryRunner } from 'typeorm';
import {
  COMMODITY_ID_FIELDS,
  COMMODITY_ID_ARRAY_FIELDS,
  remapCommodityJson,
} from './fabrication-values-v1';
import { catalogQuote as q } from './catalog-relations-v1';
type IdMaps = Record<string, { map: Record<string, number> }>;
const identities = JSON.parse(
  readFileSync(join(__dirname, 'swu-catalog-ids.json'), 'utf8'),
) as IdMaps;
const referenceManifest = JSON.parse(
  readFileSync(join(__dirname, 'swu-research-references.json'), 'utf8'),
) as Record<string, Record<string, Record<string, number>>>;
for (const [file, refs] of Object.entries(referenceManifest))
  for (const [old, byFaction] of Object.entries(refs))
    for (const [faction, target] of Object.entries(byFaction))
      if (identities.technology.map[`${faction}/${old}`] !== target)
        throw new Error(
          `Ungültige eingefrorene Forschungszuordnung: ${file}/${faction}/${old}`,
        );
const already = JSON.parse(
  readFileSync(join(__dirname, 'fabrication-commodity-ids-v1.json'), 'utf8'),
) as Record<string, number>;
const commodity = Object.fromEntries(
  Object.entries(identities.commodity.map).filter(
    ([key]) => !Object.hasOwn(already, key),
  ),
);
const fields: Record<string, string> = {
  colonizationBuildingId: 'building',
  startBuildingId: 'building',
  buildingId: 'building',
  fromBuildingId: 'building',
  toBuildingId: 'building',
  alternateBuildingId: 'building',
  buildingsId: 'building',
  buildingFunctionId: 'buildingFunction',
  airfieldFunctionId: 'buildingFunction',
  upgradeId: 'upgrade',
  terraformingId: 'terraforming',
  torpedoTypeId: 'torpedo',
  colonyClassId: 'colonyClass',
  originalClassId: 'colonyClass',
};
const arrays: Record<string, string> = {
  buildingIds: 'building',
  buildingFunctionIds: 'buildingFunction',
  allowedBuildingFunctionIds: 'buildingFunction',
  colonizeableFields: 'surface',
  workerBuildingIds: 'building',
  housingBuildingIds: 'building',
};
const techFields = new Set([
  'techId',
  'researchId',
  'unlockTechId',
  'targetTechId',
  'startResearchTechId',
]);
const techArrays = new Set([
  'techIds',
  'enabledRootResearchIds',
  'completedTechIds',
]);
export function mappedTech(value: unknown, faction?: string | null): unknown {
  if (value === null || value === undefined || value === 0) return value;
  const exact = faction
    ? (identities.technology.map[`${faction}/${value}`] ??
      identities.technology.map[`SHARED/${value}`])
    : undefined;
  if (exact !== undefined)
    return typeof value === 'string' ? String(exact) : exact;
  const matches = Object.entries(identities.technology.map).filter(
    ([key]) => key.split('/')[1] === String(value),
  );
  if (!matches.length) return value;
  if (matches.length !== 1)
    throw new Error(
      `Mehrdeutige Forschungsreferenz ${value}; Fraktionskontext ${faction ?? 'fehlt'}`,
    );
  return typeof value === 'string' ? String(matches[0][1]) : matches[0][1];
}
function id(value: unknown, kind: string): unknown {
  const next = identities[kind].map[String(value)];
  return next === undefined
    ? value
    : typeof value === 'string'
      ? String(next)
      : next;
}
export function remapCatalogReferences(
  value: unknown,
  field = '',
  faction?: string | null,
): unknown {
  if (
    ['fieldType', 'terrainTileId'].includes(field) &&
    (typeof value === 'number' || typeof value === 'string')
  )
    return id(value, 'surface');
  if (techFields.has(field)) return mappedTech(value, faction);
  if (fields[field]) return id(value, fields[field]);
  if (Array.isArray(value))
    return value.map((v) =>
      techArrays.has(field)
        ? mappedTech(v, faction)
        : arrays[field]
          ? id(v, arrays[field])
          : remapCatalogReferences(v, '', faction),
    );
  if (value && typeof value === 'object') {
    const context =
      Reflect.get(value, 'faction') ??
      Reflect.get(value, 'factionKey') ??
      faction;
    const researchId = Reflect.get(value, 'researchId');
    const source =
      Reflect.get(value, 'itemKey') !== undefined
        ? 'fabrication/stu-fabrication.yaml'
        : Reflect.get(value, 'fromFieldType') !== undefined
          ? 'terraforming/stu-terraforming.yaml'
          : Reflect.get(value, 'baseDamage') !== undefined
            ? 'torpedoes/stu-torpedoes.yaml'
            : undefined;
    const explicit =
      source && !context
        ? referenceManifest[source]?.[String(researchId)]
        : undefined;
    if (explicit && Object.keys(explicit).length > 1) {
      const result = Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => key !== 'researchId')
          .map(([key, v]) => [key, remapCatalogReferences(v, key, context)]),
      );
      return {
        ...result,
        researchId: null,
        researchRequirements: Object.entries(explicit).map(
          ([faction, techId]) => ({ faction, techId }),
        ),
      };
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        remapCatalogReferences(v, key, context),
      ]),
    );
  }
  return value;
}
export async function migrateCatalogReferences(
  runner: QueryRunner,
): Promise<void> {
  const networkMap = JSON.stringify(identities.tradeNetwork.map);
  const overlaps = await runner.query(
    `SELECT count(*)::int AS count FROM trade_shoutbox_entries e JOIN trade_posts p ON p."networkId"=e."networkId" JOIN users u ON u.id=p."ownerId" WHERE NOT u."isNpc" AND p."networkId"=p."ownerId" AND $1::jsonb ? e."networkId"::text`,
    [networkMap],
  );
  if (overlaps[0].count)
    throw new Error(
      `${overlaps[0].count} mehrdeutige NPC-/Spielerhandelsnetzreferenzen in gespeichertem Handelsverlauf`,
    );
  await runner.query(
    `UPDATE basic_trade_rates SET "networkId"=($1::jsonb->>"networkId"::text)::int WHERE $1::jsonb ? "networkId"::text`,
    [networkMap],
  );
  await runner.query(
    `UPDATE trade_shoutbox_entries SET "networkId"=($1::jsonb->>"networkId"::text)::int WHERE $1::jsonb ? "networkId"::text`,
    [networkMap],
  );
  await runner.query(
    `UPDATE trade_posts p SET "networkId"=($1::jsonb->>p."networkId"::text)::int WHERE $1::jsonb ? p."networkId"::text AND EXISTS(SELECT 1 FROM users u WHERE u.id=p."ownerId" AND u."isNpc")`,
    [networkMap],
  );
  const cols: { table: string; column: string; type: string }[] =
    await runner.query(
      `SELECT table_name AS "table",column_name AS "column",udt_name AS "type" FROM information_schema.columns WHERE table_schema=current_schema() AND udt_name IN ('int4','int8','_int4','jsonb','json','varchar','text') ORDER BY table_name,column_name`,
    );
  const relevant = cols.filter(
    (c) =>
      c.table !== 'migrations' &&
      !(c.table === 'fabrication_items' && c.column === 'options') &&
      (COMMODITY_ID_FIELDS.has(c.column) ||
        COMMODITY_ID_ARRAY_FIELDS.has(c.column) ||
        fields[c.column] ||
        arrays[c.column] ||
        techFields.has(c.column) ||
        techArrays.has(c.column) ||
        c.type === 'jsonb' ||
        c.type === 'json' ||
        ([
          'colonies',
          'celestial_objects',
          'celestial_class_discoveries',
        ].includes(c.table) &&
          c.column === 'classId') ||
        (['colony_fields', 'planet_fields'].includes(c.table) &&
          [
            'fieldType',
            'type',
            'fieldTypeId',
            'terrainTileId',
            'terraformingTargetType',
          ].includes(c.column))),
  );
  const userRows: { id: number; faction: string | null }[] = await runner.query(
    'SELECT id,faction FROM users',
  );
  const users = new Map(userRows.map((row) => [row.id, row.faction]));
  const userTables = new Set(
    cols.filter((c) => c.column === 'userId').map((c) => c.table),
  );
  const factionTables = new Set(
    cols
      .filter(
        (c) =>
          c.column === 'faction' ||
          c.column === 'factionKey' ||
          (c.table === 'factions' && c.column === 'key'),
      )
      .map((c) => c.table),
  );
  const byTable = new Map<string, typeof relevant>();
  for (const c of relevant)
    byTable.set(c.table, [...(byTable.get(c.table) ?? []), c]);
  for (const [table, columns] of byTable) {
    await runner.query(`LOCK TABLE ${q(table)} IN ACCESS EXCLUSIVE MODE`);
    const rows: Record<string, unknown>[] = await runner.query(
      `SELECT ctid::text AS _tid,* FROM ${q(table)}`,
    );
    for (const row of rows) {
      const faction = factionTables.has(table)
        ? String(row.faction ?? row.factionKey ?? row.key)
        : userTables.has(table)
          ? users.get(Number(row.userId))
          : undefined;
      const changes: Record<string, unknown> = {};
      for (const c of columns) {
        const original = row[c.column];
        if (original == null) continue;
        const kind = COMMODITY_ID_FIELDS.has(c.column)
          ? 'commodity'
          : (fields[c.column] ??
            (techFields.has(c.column)
              ? 'technology'
              : c.column === 'classId'
                ? 'colonyClass'
                : undefined));
        if (kind) {
          const targets =
            kind === 'commodity'
              ? Object.values(commodity)
              : Object.values(identities[kind].map);
          if (targets.includes(Number(original)))
            throw new Error(
              `SWU-Ziel-ID bereits im Altbestand: ${table}.${c.column}=${original}`,
            );
        }
        if (
          COMMODITY_ID_ARRAY_FIELDS.has(c.column) &&
          (original as number[]).some((n) =>
            Object.values(commodity).includes(n),
          )
        )
          throw new Error(
            `SWU-Warenziel bereits im Altbestand: ${table}.${c.column}`,
          );
        if (c.type === 'jsonb' || c.type === 'json') {
          const probe = Object.fromEntries(
            Object.values(commodity).map((n) => [n, -1]),
          );
          if (
            !isDeepStrictEqual(
              original,
              remapCommodityJson(original, probe, c.column),
            )
          )
            throw new Error(
              `SWU-Warenziel bereits im Altbestand: ${table}.${c.column}`,
            );
        }
        let next: unknown = original;
        if (COMMODITY_ID_FIELDS.has(c.column))
          next = commodity[String(original)] ?? original;
        else if (COMMODITY_ID_ARRAY_FIELDS.has(c.column))
          next = (original as number[]).map((n) => commodity[n] ?? n);
        else if (c.column === 'classId') next = id(original, 'colonyClass');
        else if (
          ['colony_fields', 'planet_fields'].includes(table) &&
          [
            'fieldType',
            'type',
            'fieldTypeId',
            'terrainTileId',
            'terraformingTargetType',
          ].includes(c.column)
        )
          next = id(original, 'surface');
        else if (c.type === 'jsonb' || c.type === 'json')
          next = remapCatalogReferences(
            remapCommodityJson(original, commodity, c.column),
            c.column,
            faction,
          );
        else next = remapCatalogReferences(original, c.column, faction);
        if (!isDeepStrictEqual(original, next)) changes[c.column] = next;
      }
      const keys = Object.keys(changes);
      if (keys.length)
        await runner.query(
          `UPDATE ${q(table)} SET ${keys.map((key, i) => `${q(key)}=$${i + 1}`).join(',')} WHERE ctid=$${keys.length + 1}::tid`,
          [
            ...keys.map((k) =>
              columns.find((c) => c.column === k)?.type === 'jsonb' ||
              columns.find((c) => c.column === k)?.type === 'json'
                ? JSON.stringify(changes[k])
                : changes[k],
            ),
            row._tid,
          ],
        );
    }
  }
}
