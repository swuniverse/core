import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Corvette hulls have base module level 2 (stu_rumps_module_level; salvage corvettes already ship
 * with level 2 modules). The standard and cartographer buildplans were created with level 1
 * modules (salvage corvettes included); this raises every module of them by one level (commodity id + 1). The Astrometrie-Labor
 * (19006) keeps its single level.
 */
const CORVETTE_KEYS = [
  'REBEL_CORVETTE_DEFENDER',
  'REBEL_CORVETTE_HAMMERHEAD',
  'REBEL_CORVETTE_BRAHATOK',
  'EMPIRE_CORVETTE_RENDILI',
  'EMPIRE_CORVETTE_RAIDER',
  'EMPIRE_CORVETTE_LISTENER',
  'SALVAGE_CORVETTE_C70_CHARGER',
  'SALVAGE_CORVETTE_LAAT_I',
  'SALVAGE_CORVETTE_ST_70',
  'SALVAGE_CORVETTE_C9979',
];
const ASTROMETRY_LAB = 19006;

async function shiftLevel(runner: QueryRunner, delta: 1 | -1, hullRemainder: 1 | 2): Promise<void> {
  await runner.query(
    `UPDATE admin_ship_buildplans b
        SET "moduleSelections" = (
          SELECT jsonb_agg(
                   CASE WHEN (e->>'commodityId')::int = $3 THEN e
                        ELSE jsonb_set(e, '{commodityId}', to_jsonb((e->>'commodityId')::int + $2::int)) END
                   ORDER BY ord)
            FROM jsonb_array_elements(b."moduleSelections") WITH ORDINALITY t(e, ord))
       FROM ship_class_defs c
      WHERE c."id" = b."shipClassId" AND c."key" = ANY($1)
        AND b."name" IN ('Standard ' || c."name", 'Kartograf ' || c."name")
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(b."moduleSelections") h
           WHERE h->>'slotId' = 'corvette-hull-1' AND (h->>'commodityId')::int % 100 = $4::int)`,
    [CORVETTE_KEYS, delta, ASTROMETRY_LAB, hullRemainder],
  );
}

export class CorvettePlansBaseLevel220261129160000 implements MigrationInterface {
  name = 'CorvettePlansBaseLevel220261129160000';

  async up(runner: QueryRunner): Promise<void> {
    await shiftLevel(runner, 1, 1);
  }

  async down(runner: QueryRunner): Promise<void> {
    await shiftLevel(runner, -1, 2);
  }
}
