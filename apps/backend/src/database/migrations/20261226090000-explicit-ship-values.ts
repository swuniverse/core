import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  effectiveSlots,
  hangarBuildCosts,
  legacySpecialSlots,
  resolveShipClassCrew,
} from './support/ship-values-v1';

export class ExplicitShipValues20261226090000 implements MigrationInterface {
  name = 'ExplicitShipValues1798275600000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ship_class_defs, ship_rumps, ship_class_slot_rules, ship_class_hangar,
        ship_class_build_costs, fabrication_items, fabrication_item_costs IN ACCESS EXCLUSIVE MODE
    `);
    const classes = await runner.query(
      `SELECT * FROM ship_class_defs WHERE "sortOrder" IS NOT NULL`,
    );
    const rumps = await runner.query('SELECT * FROM ship_rumps');
    const oldRules = await runner.query('SELECT * FROM ship_class_slot_rules');
    const hangars = await runner.query('SELECT * FROM ship_class_hangar');
    const buildCosts = await runner.query(
      'SELECT * FROM ship_class_build_costs ORDER BY position',
    );
    const items = await runner.query(`
      SELECT i."outputCommodityId", i."outputAmount", COALESCE((
        SELECT jsonb_agg(jsonb_build_object('commodityId', c."commodityId", 'amount', c.amount) ORDER BY c.position)
        FROM fabrication_item_costs c WHERE c."itemKey"=i."itemKey"
      ), '[]') AS costs FROM fabrication_items i ORDER BY i."sortOrder"
    `);
    const layouts = [];
    const effectiveHangars = [];
    for (const hull of classes) {
      const rump = rumps.find(
        (r: { shipClassKey: string }) => r.shipClassKey === hull.key,
      );
      const effectiveCrew = resolveShipClassCrew(
        {
          ...hull,
          crewMin: hull.classCrewMin,
          crewMax: hull.classCrewMax,
          ...(hull.category === 'STATION'
            ? { buildMode: undefined, sizeClass: undefined }
            : {}),
        },
        () => (rump?.maxCrew == null ? undefined : rump),
      );
      if (
        effectiveCrew.crewMin !== hull.crewMin ||
        effectiveCrew.crewMax !== hull.crewMax
      )
        throw new Error(
          `Crew values disagree for ${hull.key}: stored ${hull.crewMin}/${hull.crewMax}, effective ${effectiveCrew.crewMin}/${effectiveCrew.crewMax}`,
        );
      const rule = oldRules.find(
        (r: { category: string }) => r.category === hull.category,
      );
      if (rule) {
        const adjusted = effectiveSlots(
          rule,
          hull.category === 'STATION'
            ? rump?.specialSlots
            : legacySpecialSlots(hull.sizeClass, hull.role),
        );
        layouts.push({ ...adjusted, shipClassKey: hull.key });
        if (hull.allowedBuildingFunctionIds == null) {
          await runner.query(
            'UPDATE ship_class_defs SET "allowedBuildingFunctionIds"=$2 WHERE key=$1',
            [hull.key, rule.allowedBuildingFunctionIds],
          );
        }
      }
      const hangar = hangars.find(
        (h: { shipClassKey: string }) => h.shipClassKey === hull.key,
      );
      if (!hangar) continue;
      const costs = buildCosts.filter(
        (c: { shipClassId: number }) => c.shipClassId === hull.id,
      );
      if (!hangar.buildCosts.length)
        hangar.buildCosts = costs.filter(
          (c: { commodityId: number }) => c.commodityId < 10000,
        );
      if (!hangar.defaultModuleCommodityIds.length)
        hangar.defaultModuleCommodityIds = costs.flatMap(
          (c: { commodityId: number; amount: number }) =>
            c.commodityId >= 10000
              ? Array<number>(c.amount).fill(c.commodityId)
              : [],
        );
      const lookup = (id: number) =>
        items.find(
          (i: { outputCommodityId: number }) => i.outputCommodityId === id,
        );
      const unit = hangarBuildCosts(hangar, 1, lookup);
      for (let amount = 2; amount <= 50; amount++) {
        const fromUnit = unit.map((cost) => ({
          ...cost,
          amount: cost.amount * amount,
        }));
        if (
          JSON.stringify(fromUnit) !==
          JSON.stringify(hangarBuildCosts(hangar, amount, lookup))
        )
          throw new Error(
            `Hangar price is not linear for ${hull.key} at amount ${amount}`,
          );
      }
      effectiveHangars.push({
        ...hangar,
        buildCosts: unit,
        startCosts: hangar.startCosts ?? [],
      });
    }
    if (effectiveHangars.length !== hangars.length)
      throw new Error('Some hangars do not have an active ship class');
    await runner.query(`
      DROP TABLE ship_class_slot_rules;
      CREATE TABLE ship_class_slot_rules (
        "shipClassKey" varchar(64) PRIMARY KEY REFERENCES ship_class_defs(key) ON DELETE CASCADE,
        "layoutKey" varchar(64) NOT NULL, "imageKey" varchar(64) NOT NULL
      );
      CREATE TABLE ship_class_slots (
        "shipClassKey" varchar(64) REFERENCES ship_class_slot_rules("shipClassKey") ON DELETE CASCADE,
        "slotId" text NOT NULL, "moduleCategory" text NOT NULL, label text NOT NULL,
        "anchorX" double precision NOT NULL, "anchorY" double precision NOT NULL,
        "calloutSide" text NOT NULL, "order" integer NOT NULL, required boolean,
        PRIMARY KEY ("shipClassKey", "slotId"), UNIQUE ("shipClassKey", "order")
      );
      CREATE TABLE ship_class_hangar_costs (
        "shipClassKey" varchar(64) REFERENCES ship_class_hangar("shipClassKey") ON DELETE CASCADE,
        phase text NOT NULL CHECK (phase IN ('build','start')), position int NOT NULL,
        "commodityId" int NOT NULL, amount int NOT NULL CHECK (amount > 0),
        PRIMARY KEY ("shipClassKey", phase, position)
      );
      CREATE TABLE ship_class_hangar_modules (
        "shipClassKey" varchar(64) REFERENCES ship_class_hangar("shipClassKey") ON DELETE CASCADE,
        position int NOT NULL, "commodityId" int NOT NULL, PRIMARY KEY ("shipClassKey", position)
      );
      ALTER TABLE ship_class_hangar ADD FOREIGN KEY ("shipClassKey") REFERENCES ship_class_defs(key) ON DELETE CASCADE;
      ALTER TABLE ship_class_hangar DROP COLUMN "startCosts", DROP COLUMN "buildCosts", DROP COLUMN "defaultModuleCommodityIds";
      ALTER TABLE ship_class_defs DROP COLUMN "classCrewMin", DROP COLUMN "classCrewMax", DROP COLUMN "crewFromClass";
      ALTER TABLE ship_rumps DROP COLUMN "baseCrew", DROP COLUMN "maxCrew", DROP COLUMN "baseHull",
        DROP COLUMN "baseShield", DROP COLUMN "baseEps", DROP COLUMN "baseReactor", DROP COLUMN "baseDamage",
        DROP COLUMN "baseSensorRange", DROP COLUMN "baseEvadeChance", DROP COLUMN "baseHitChance",
        DROP COLUMN "baseWarpdrive", DROP COLUMN "specialSlots";
    `);
    const insert = async (table: string, rows: object[]) =>
      runner.query(
        `INSERT INTO "${table}" SELECT * FROM jsonb_populate_recordset(NULL::"${table}", $1::jsonb)`,
        [JSON.stringify(rows)],
      );
    await insert('ship_class_slot_rules', layouts);
    await insert(
      'ship_class_slots',
      layouts.flatMap((l) =>
        l.slots.map((slot: object) => ({
          ...slot,
          shipClassKey: l.shipClassKey,
        })),
      ),
    );
    await insert(
      'ship_class_hangar_costs',
      effectiveHangars.flatMap((h) =>
        (['build', 'start'] as const).flatMap((phase) =>
          (phase === 'build' ? h.buildCosts : h.startCosts).map(
            (
              cost: { commodityId: number; amount: number },
              position: number,
            ) => ({
              shipClassKey: h.shipClassKey,
              phase,
              position,
              commodityId: cost.commodityId,
              amount: cost.amount,
            }),
          ),
        ),
      ),
    );
    await insert(
      'ship_class_hangar_modules',
      effectiveHangars.flatMap((h) =>
        h.defaultModuleCommodityIds.map(
          (commodityId: number, position: number) => ({
            shipClassKey: h.shipClassKey,
            position,
            commodityId,
          }),
        ),
      ),
    );
  }

  async down(): Promise<void> {
    throw new Error(
      'Restore the pre-migration database backup to recover the original ship data',
    );
  }
}
