import { MigrationInterface, QueryRunner } from 'typeorm';
import { AWARD_CATALOG } from '../../modules/awards/award.catalog';

const PLACEHOLDER = '/favicon.ico';
const LEGACY_LAYER_SYSTEMS_IMAGE = AWARD_CATALOG.find((award) => award.key === 'DATABASE_COMPLETE')!.image;

/** soc-AUD-12b: own artwork for every catalog award instead of the favicon placeholder. */
export class SetAwardImages20261202120000 implements MigrationInterface {
  name = 'SetAwardImages20261202120000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const award of AWARD_CATALOG) {
      await queryRunner.query(`UPDATE "awards" SET "image" = $2 WHERE "key" = $1`, [award.key, award.image]);
    }
    // Legacy per-layer star system awards (replaced by NAVIGATOR_*) are still owned by players.
    await queryRunner.query(
      `UPDATE "awards" SET "image" = $1 WHERE "key" LIKE 'DATABASE\\_SYSTEMS\\_L%' AND "image" = $2`,
      [LEGACY_LAYER_SYSTEMS_IMAGE, PLACEHOLDER],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "awards" SET "image" = $1 WHERE "key" = ANY($2) OR "key" LIKE 'DATABASE\\_SYSTEMS\\_L%'`, [
      PLACEHOLDER,
      AWARD_CATALOG.map((award) => award.key),
    ]);
  }
}
