import type { QueryRunner } from 'typeorm';

/** Explicitly approved removal of the obsolete Raider scout research, including completed records. */
export const REMOVED_RESEARCH_TECH_IDS = [434003] as const;

/** Definitions removed by the earlier ship line-up changes (1a2c6dd / 0895e9a). */
const retired = [
  { techId: 434901, name: 'VCX-100 Aufklärer' },
  { techId: 434011, name: 'HWK-290 Aufklärer' },
  { techId: 459101, name: 'Venator-Klasse Kreuzer' },
  { techId: 442111, name: 'MC75 Sternkreuzer' },
  { techId: 454011, name: 'Corvus-Klasse Forschungsschiff' },
];

/** Remove explicitly discarded research and preserve completed history of other retired definitions. */
export async function archiveRetiredResearch(
  runner: QueryRunner,
  currentTechIds: readonly number[],
): Promise<void> {
  const ids = retired.map((row) => row.techId);
  const referencedIds = [...ids, ...REMOVED_RESEARCH_TECH_IDS];
  if (REMOVED_RESEARCH_TECH_IDS.some((id) => currentTechIds.includes(id)))
    throw new Error('Zu entfernende Altforschung ist noch Teil des aktiven Katalogs');
  const [active]: { count: number }[] = await runner.query(
    `SELECT count(*)::int AS count FROM research WHERE ("techId"=ANY($1::int[]) AND status<>'COMPLETED') OR ("targetTechId"=ANY($2::int[]) AND "techId"<>ALL($3::int[]))`,
    [ids, referencedIds, REMOVED_RESEARCH_TECH_IDS],
  );
  const [grants]: { count: number }[] = await runner.query(
    'SELECT count(*)::int AS count FROM research_reward_grant WHERE "techId"=ANY($1::int[])',
    [referencedIds],
  );
  const [classes]: { count: number }[] = await runner.query(
    'SELECT count(*)::int AS count FROM ship_class_defs WHERE "unlockTechId" IS NOT NULL AND "unlockTechId"<>ALL($1::int[]) AND "sortOrder" IS NOT NULL',
    [currentTechIds],
  );
  if (active.count || grants.count || classes.count)
    throw new Error(
      'Entfernte Forschungsdefinition wird noch von aktiver Forschung, Schiffsklassen oder Belohnungen verwendet; Bestandskorrektur erforderlich',
    );
  await runner.query(
    'DELETE FROM research WHERE "techId"=ANY($1::int[])',
    [REMOVED_RESEARCH_TECH_IDS],
  );
  await runner.query(`CREATE TABLE retired_research_records (
    id integer PRIMARY KEY,
    "userId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    "definitionName" text NOT NULL,
    "archivedAt" timestamptz NOT NULL DEFAULT now(),
    record jsonb NOT NULL CHECK (jsonb_typeof(record)='object' AND record->>'status'='COMPLETED')
  )`);
  await runner.query(
    `INSERT INTO retired_research_records(id,"userId","definitionName",record)
    SELECT r.id,r."userId",d.name,to_jsonb(r)
    FROM research r JOIN jsonb_to_recordset($1::jsonb) AS d("techId" integer,name text) ON r."techId"=d."techId"
    WHERE r.status='COMPLETED'`,
    [JSON.stringify(retired)],
  );
  await runner.query(
    'DELETE FROM research r USING retired_research_records a WHERE r.id=a.id AND r."userId"=a."userId"',
  );
  await runner.query(`CREATE TABLE retired_ship_class_research (
    "shipClassId" integer PRIMARY KEY,
    "className" text NOT NULL,
    "archivedAt" timestamptz NOT NULL DEFAULT now(),
    record jsonb NOT NULL CHECK(jsonb_typeof(record)='object')
  )`);
  await runner.query(
    `INSERT INTO retired_ship_class_research("shipClassId","className",record)
    SELECT c.id,c.name,to_jsonb(c) FROM ship_class_defs c
    WHERE c."sortOrder" IS NULL AND c."unlockTechId" IS NOT NULL AND c."unlockTechId"<>ALL($1::int[])`,
    [currentTechIds],
  );
  await runner.query(
    `UPDATE ship_class_defs c SET "unlockTechId"=NULL FROM retired_ship_class_research a WHERE c.id=a."shipClassId"`,
  );
}
