import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * sc-AUD-12b: each field type resource carries its stock (`maxStock`, SWU balance 10 000; STU has no data).
 * Existing stocks take the new max and are capped to it, never raised.
 */
export class CalibrateLocationMiningStock1796295600000 implements MigrationInterface {
  name = 'CalibrateLocationMiningStock1796295600000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      UPDATE "galaxy_field_types" t
         SET "miningResources" = (
           SELECT jsonb_agg(
                    CASE WHEN e.r ? 'maxStock' THEN e.r
                         ELSE e.r || '{"maxStock": 10000}'::jsonb END
                    ORDER BY e.ord)
             FROM jsonb_array_elements(t."miningResources") WITH ORDINALITY AS e(r, ord))
       WHERE EXISTS (
         SELECT 1 FROM jsonb_array_elements(t."miningResources") r
          WHERE NOT r ? 'maxStock')
    `);
    await runner.query(`
      UPDATE "location_mining" m
         SET "maxAmount" = limits."maxStock",
             "actualAmount" = LEAST(m."actualAmount", limits."maxStock"),
             "depletedAt" = CASE WHEN m."actualAmount" >= limits."maxStock"
                                 THEN NULL ELSE m."depletedAt" END
        FROM (
          SELECT l.id AS "locationId",
                 (r->>'commodityId')::int AS "commodityId",
                 (r->>'maxStock')::int AS "maxStock"
            FROM "space_locations" l
            LEFT JOIN "galaxy_fields" gf ON gf.id = l."galaxyFieldId"
            LEFT JOIN "system_fields" sf ON sf.id = l."systemFieldId"
            JOIN "galaxy_field_types" t
              ON t.id = COALESCE(gf."fieldTypeId", sf."fieldTypeId")
           CROSS JOIN jsonb_array_elements(t."miningResources") r
        ) limits
       WHERE limits."locationId" = m."locationId"
         AND limits."commodityId" = m."commodityId"
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    // Capped stocks stay capped; only the configuration is removed.
    await runner.query(`
      UPDATE "galaxy_field_types" t
         SET "miningResources" = (
           SELECT jsonb_agg(e.r - 'maxStock' ORDER BY e.ord)
             FROM jsonb_array_elements(t."miningResources") WITH ORDINALITY AS e(r, ord))
       WHERE jsonb_array_length(t."miningResources") > 0
    `);
  }
}
