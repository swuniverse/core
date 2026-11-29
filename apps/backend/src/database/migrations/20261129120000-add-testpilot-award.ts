import { MigrationInterface, QueryRunner } from 'typeorm';
import { factionAwardRows } from '../../modules/awards/faction-awards';

/** Testpilot award (registered before 1 March 2027), one key per faction. */
export class AddTestpilotAward20261129120000 implements MigrationInterface {
  name = 'AddTestpilotAward20261129120000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const row of factionAwardRows('TESTPILOT')) {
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
    await queryRunner.query(`DELETE FROM "awards" WHERE "key" IN ('TESTPILOT_REBEL', 'TESTPILOT_EMPIRE')`);
  }
}
