import { MigrationInterface, QueryRunner } from 'typeorm';
import { factionAwardRows } from '../../modules/awards/faction-awards';

/** Faction award "Kleine Schritte" for the first trade licence (-5 % construction and geoengineering time). */
export class AddSmallStepsAward20261129130000 implements MigrationInterface {
  name = 'AddSmallStepsAward20261129130000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const row of factionAwardRows('SMALL_STEPS')) {
      await queryRunner.query(
        `INSERT INTO "awards" ("key", "description", "image", "prestige", "isNpc")
         VALUES ($1, $2, $3, $4, false)
         ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description",
           "image" = EXCLUDED."image", "prestige" = EXCLUDED."prestige"`,
        [row.key, row.description, row.image, row.prestige],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const keys = factionAwardRows('SMALL_STEPS').map((row) => row.key);
    await queryRunner.query(`DELETE FROM "user_awards" WHERE "awardKey" = ANY($1)`, [keys]);
    await queryRunner.query(`DELETE FROM "awards" WHERE "key" = ANY($1)`, [keys]);
  }
}
