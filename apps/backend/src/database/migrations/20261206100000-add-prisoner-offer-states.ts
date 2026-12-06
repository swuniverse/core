import { MigrationInterface, QueryRunner } from 'typeorm';

/** Open/closed state of the prisoner offers per player (decides when order 66 is sent), plus partial indexes for the prisoner lookups. */
export class AddPrisonerOfferStates20261206100000 implements MigrationInterface {
  name = 'AddPrisonerOfferStates20261206100000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE IF NOT EXISTS "prisoner_offer_states" (
        "userId" integer PRIMARY KEY,
        "active" boolean NOT NULL DEFAULT false,
        "updatedAt" timestamp NOT NULL DEFAULT now()
      )`,
    );
    // Only the few prisoner rows are indexed, so the lookups never scan the big storage tables.
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_cargo_items_prisoner" ON "cargo_items" ("spacecraftId") WHERE "commodityId" = 76 AND "amount" > 0`);
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_colony_storage_prisoner" ON "colony_storage" ("colonyId") WHERE "commodityId" = 76 AND "amount" > 0`);
    await runner.query(`CREATE INDEX IF NOT EXISTS "IDX_trade_account_storage_prisoner" ON "trade_account_storage" ("userId") WHERE "commodityId" = 76 AND "amount" > 0`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX IF EXISTS "IDX_cargo_items_prisoner"`);
    await runner.query(`DROP INDEX IF EXISTS "IDX_colony_storage_prisoner"`);
    await runner.query(`DROP INDEX IF EXISTS "IDX_trade_account_storage_prisoner"`);
    await runner.query(`DROP TABLE IF EXISTS "prisoner_offer_states"`);
  }
}
