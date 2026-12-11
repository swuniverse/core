import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The load of a ship is the sum of its cargo rows (STU); the stored counter drifted.
 * Rows without goods are removed like `takeFromHold` does.
 * Millisecond class timestamp: must follow FlightSignatureCreatedAtTimestamptz1796983200000.
 */
export class DropSpacecraftCargoUsed1797069600000 implements MigrationInterface {
  name = 'DropSpacecraftCargoUsed1797069600000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`DELETE FROM "cargo_items" WHERE "amount" <= 0`);
    await runner.query(`ALTER TABLE "spacecraft" DROP COLUMN "cargoUsed"`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "spacecraft" ADD COLUMN "cargoUsed" integer NOT NULL DEFAULT 0`);
    await runner.query(
      `UPDATE "spacecraft" s SET "cargoUsed" = c."total"
         FROM (SELECT "spacecraftId", SUM("amount")::int AS "total" FROM "cargo_items" GROUP BY "spacecraftId") c
        WHERE c."spacecraftId" = s."id"`,
    );
  }
}
