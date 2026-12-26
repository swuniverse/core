import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A supply mission keeps the good and amount it was accepted with. */
export class FrontSupplyGoods20270115090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      ALTER TABLE civil_war_mission
        ADD supply_commodity_id integer,
        ADD supply_amount smallint CHECK (supply_amount > 0);
      -- Until now every supply mission asked for 10 Doonium.
      UPDATE civil_war_mission SET supply_commodity_id=800000276, supply_amount=10 WHERE kind='SUPPLY';
      ALTER TABLE civil_war_mission ADD CONSTRAINT civil_war_mission_supply_check
        CHECK ((kind='SUPPLY') = (supply_commodity_id IS NOT NULL AND supply_amount IS NOT NULL));
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      ALTER TABLE civil_war_mission DROP CONSTRAINT civil_war_mission_supply_check,
        DROP COLUMN supply_commodity_id, DROP COLUMN supply_amount;
    `);
  }
}
