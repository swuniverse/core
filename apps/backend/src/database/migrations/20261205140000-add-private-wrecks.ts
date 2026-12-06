import { MigrationInterface, QueryRunner } from 'typeorm';

/** Private Trümmerfelder (Auftrag des Hutten): nur der Besitzer sieht und birgt sie. */
export class AddPrivateWrecks20261205140000 implements MigrationInterface {
  name = 'AddPrivateWrecks20261205140000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "spacecraft_wrecks" ADD COLUMN "ownerUserId" integer REFERENCES "users"("id") ON DELETE CASCADE`,
    );
    await runner.query(
      `CREATE INDEX "IDX_spacecraft_wrecks_owner" ON "spacecraft_wrecks" ("ownerUserId") WHERE "ownerUserId" IS NOT NULL`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX "IDX_spacecraft_wrecks_owner"`);
    await runner.query(`ALTER TABLE "spacecraft_wrecks" DROP COLUMN "ownerUserId"`);
  }
}
