import { MigrationInterface, QueryRunner } from 'typeorm';

/** Private Schiffe (Auftrag des Hutten, z. B. Kurierschiff): nur der genannte Spieler sieht sie. */
export class AddPrivateSpacecraft20261205160000 implements MigrationInterface {
  name = 'AddPrivateSpacecraft20261205160000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "spacecraft" ADD COLUMN "privateToUserId" integer REFERENCES "users"("id") ON DELETE SET NULL`,
    );
    await runner.query(
      `CREATE INDEX "IDX_spacecraft_private_to_user" ON "spacecraft" ("privateToUserId") WHERE "privateToUserId" IS NOT NULL`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX "IDX_spacecraft_private_to_user"`);
    await runner.query(`ALTER TABLE "spacecraft" DROP COLUMN "privateToUserId"`);
  }
}
