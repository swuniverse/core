import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Kartograf" buildplans: the standard fit of the Braha'tok and the IGV-55 Listener plus an
 * Astrometrie-Labor (19006) in the first special slot. Sold at the faction supply posts.
 */
const CLASS_KEYS = ['REBEL_CORVETTE_BRAHATOK', 'EMPIRE_CORVETTE_LISTENER'];
const ASTROMETRY_LAB = 19006;
const SPECIAL_SLOT = 'corvette-cargo-1';

export class CartographerBuildplans20261129140000 implements MigrationInterface {
  name = 'CartographerBuildplans20261129140000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `INSERT INTO admin_ship_buildplans ("name", "shipClassId", "moduleSelections")
       SELECT 'Kartograf ' || c."name", c."id",
              b."moduleSelections" || jsonb_build_array(jsonb_build_object('slotId', $2::text, 'commodityId', $3::int))
       FROM ship_class_defs c
       JOIN admin_ship_buildplans b ON b."shipClassId" = c."id" AND b."name" = 'Standard ' || c."name"
       WHERE c."key" = ANY($1)
       ON CONFLICT DO NOTHING`,
      [CLASS_KEYS, SPECIAL_SLOT, ASTROMETRY_LAB],
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `DELETE FROM admin_ship_buildplans WHERE "name" LIKE 'Kartograf %'
         AND "shipClassId" IN (SELECT "id" FROM ship_class_defs WHERE "key" = ANY($1))`,
      [CLASS_KEYS],
    );
  }
}
