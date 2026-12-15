import type { MigrationInterface, QueryRunner } from 'typeorm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StandardBuildplanDef } from '../../modules/game-data/standard-buildplans';

type FrozenStation = {
  shipClassKey: string; location: string; buildLimit: number | null;
  requiredWorkbees: number; dockCapacity: number; specialModuleCommodityIds: number[];
  buildCosts?: Array<{ commodityId: number; amount: number }>;
};

/** Frozen 02g6 values. Historical migrations never call a changing runtime sync. */
export class ExplicitConsumerValues20261228090000 implements MigrationInterface {
  name = 'ExplicitConsumerValues1798448400000';
  async up(runner: QueryRunner): Promise<void> {
    const snapshot = JSON.parse(readFileSync(join(__dirname, 'support/consumer-values-v1.json'), 'utf8')) as {
      stations: FrozenStation[]; standardBuildplans: StandardBuildplanDef[];
    };
    await runner.query('LOCK TABLE ship_class_defs, ship_class_build_costs, admin_ship_buildplans, ship_class_slots, fabrication_items, fabrication_outputs IN ACCESS EXCLUSIVE MODE');
    await runner.query(`CREATE TABLE ship_class_station_modules (
      "shipClassKey" varchar(64) NOT NULL REFERENCES ship_class_defs(key) ON DELETE CASCADE,
      position int NOT NULL CHECK (position >= 0), "commodityId" int NOT NULL CHECK ("commodityId" > 0),
      PRIMARY KEY ("shipClassKey",position), UNIQUE ("shipClassKey","commodityId")
    )`);
    for (const station of snapshot.stations) {
      const [hull] = await runner.query('SELECT * FROM ship_class_defs WHERE key=$1', [station.shipClassKey]);
      if (!hull || hull.category !== 'STATION') throw new Error(`Stationsklasse fehlt: ${station.shipClassKey}`);
      // Constructs previously carried their dock capacity in the consumer. Existing explicit metadata stays intact.
      if (hull.stationLocation == null) {
        await runner.query(`UPDATE ship_class_defs SET "stationLocation"=$2,"stationBuildLimit"=$3,
          "stationRequiredWorkbees"=$4,"stationDockCapacity"=$5 WHERE key=$1`,
          [station.shipClassKey, station.location, station.buildLimit, station.requiredWorkbees, station.dockCapacity]);
      }
      if (station.buildCosts && !(await runner.query('SELECT 1 FROM ship_class_build_costs WHERE "shipClassId"=$1', [hull.id])).length) {
        for (const [position,cost] of station.buildCosts.entries()) {
          await runner.query('INSERT INTO ship_class_build_costs ("shipClassId",position,"commodityId",amount) VALUES ($1,$2,$3,$4)', [hull.id,position,cost.commodityId,cost.amount]);
        }
      }
      for (const [position, commodityId] of station.specialModuleCommodityIds.entries()) {
        const [item] = await runner.query(`SELECT 1 FROM fabrication_items i JOIN fabrication_outputs o USING ("outputCommodityId")
          WHERE i."outputCommodityId"=$1 AND i."moduleType" IS NOT NULL AND o."shipyardType"='SPECIAL'`, [commodityId]);
        if (!item) throw new Error(`Stationsmodul fehlt: ${station.shipClassKey}/${commodityId}`);
        await runner.query('INSERT INTO ship_class_station_modules VALUES ($1,$2,$3)', [station.shipClassKey,position,commodityId]);
      }
    }
    for (const plan of snapshot.standardBuildplans) {
      const [hull] = await runner.query('SELECT id FROM ship_class_defs WHERE key=$1', [plan.shipClassKey]);
      if (!hull) throw new Error(`Standardplanklasse fehlt: ${plan.shipClassKey}`);
      if ((await runner.query(`SELECT id FROM admin_ship_buildplans WHERE "shipClassId"=$1 AND "isStandard" AND variant IS NULL`, [hull.id])).length) continue;
      const [named] = await runner.query('SELECT "shipClassId" FROM admin_ship_buildplans WHERE name=$1', [plan.name]);
      if (named) {
        if (named.shipClassId !== hull.id) throw new Error(`Standardplanname gehört zu einer anderen Klasse: ${plan.name}`);
        continue;
      }
      for (const selection of plan.moduleSelections) {
        const [slot] = await runner.query('SELECT 1 FROM ship_class_slots WHERE "shipClassKey"=$1 AND "slotId"=$2', [plan.shipClassKey, selection.slotId]);
        const [item] = await runner.query('SELECT 1 FROM fabrication_items WHERE "outputCommodityId"=$1', [selection.commodityId]);
        if (!slot || !item) throw new Error(`Standardplanverweis fehlt: ${plan.shipClassKey}/${selection.slotId}/${selection.commodityId}`);
      }
      await runner.query(`INSERT INTO admin_ship_buildplans (name,"shipClassId","moduleSelections","isStandard",variant)
        VALUES ($1,$2,$3,true,NULL)`, [plan.name,hull.id,JSON.stringify(plan.moduleSelections)]);
    }
    await runner.query('ALTER TABLE admin_ship_buildplans DROP COLUMN "hangarTopUp"');
  }

  async down(): Promise<void> {
    throw new Error('Explizite Verbraucherwerte benötigen eine Rücksicherung des zusammengehörigen Datenbank- und Code-Stands.');
  }
}
