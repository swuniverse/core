import { MigrationInterface, QueryRunner } from 'typeorm';

/** Private Hutten-Angebote (Auftrag des Hutten): nur der genannte Spieler sieht und nimmt sie an. */
export class AddPrivateTradeDeals20261205150000 implements MigrationInterface {
  name = 'AddPrivateTradeDeals20261205150000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "trade_deals" ADD COLUMN "forUserId" integer REFERENCES "users"("id") ON DELETE CASCADE`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "trade_deals" DROP COLUMN "forUserId"`);
  }
}
