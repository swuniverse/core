import { createHash } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * sc-AUD-30: the Gravitationswellenscanner (19003) is rebel-only. Imperial ships lose it and their
 * buildplans drop it. Each removed module becomes stock in the owner's oldest colony (no colony: lost).
 * Stored modules remain tradeable commodities, but imperials cannot fit them.
 */
const TACHYON_SCANNER_ID = 19003;
const TACHYON_MODULE_TYPE = 'Gravitationswellenscanner';
const EMPIRE = 'GALACTIC_EMPIRE';
const SCANNER_SELECTION = JSON.stringify([{ commodityId: TACHYON_SCANNER_ID }]);

type ModuleSelection = { slotId: string; commodityId: number };
type ColonyPlan = {
  id: number;
  userId: number;
  shipClassId: number;
  moduleSelections: ModuleSelection[];
  moduleTypes: string[];
  moduleCommodityIds: number[];
  signature: string;
};

// Same algorithm as ShipbuildingCoreService.signature; the stored jsonb key order is restored first.
function buildplanSignature(shipClassId: number, selections: ModuleSelection[]): string {
  const ordered = selections.map(({ slotId, commodityId }) => ({ slotId, commodityId }));
  return createHash('sha256')
    .update(
      JSON.stringify({
        shipClassId,
        moduleSelections: [...ordered].sort((a, b) => a.slotId.localeCompare(b.slotId)),
      }),
    )
    .digest('hex');
}

export class RemoveTachyonScannerFromEmpire1796378400000 implements MigrationInterface {
  name = 'RemoveTachyonScannerFromEmpire1796378400000';

  async up(runner: QueryRunner): Promise<void> {
    const modules: { id: number; userId: number }[] = await runner.query(
      `SELECT m."id", s."userId"
         FROM "spacecraft_modules" m
         JOIN "spacecraft" s ON s."id" = m."spacecraftId"
         JOIN "users" u ON u."id" = s."userId"
        WHERE m."moduleType" = $1 AND u."faction" = $2
        ORDER BY m."id"`,
      [TACHYON_MODULE_TYPE, EMPIRE],
    );

    const removedPerOwner = new Map<number, number>();
    for (const { userId } of modules) {
      removedPerOwner.set(userId, (removedPerOwner.get(userId) ?? 0) + 1);
    }
    for (const [userId, count] of removedPerOwner) {
      const [colony] = await runner.query(
        `SELECT "id" FROM "colonies" WHERE "userId" = $1 ORDER BY "id" LIMIT 1`,
        [userId],
      );
      if (!colony) continue;
      await runner.query(
        `INSERT INTO "colony_storage" ("colonyId", "commodityId", "amount")
         VALUES ($1, $2, $3)
         ON CONFLICT ("colonyId", "commodityId")
         DO UPDATE SET "amount" = "colony_storage"."amount" + EXCLUDED."amount"`,
        [colony.id, TACHYON_SCANNER_ID, count],
      );
    }

    if (modules.length) {
      await runner.query(`DELETE FROM "spacecraft_modules" WHERE "id" = ANY($1::int[])`, [
        modules.map((module) => module.id),
      ]);
    }
    await runner.query(
      `UPDATE "spacecraft" s
          SET "runtimeSystems" = s."runtimeSystems" - 'TACHYON_SCANNER'
         FROM "users" u
        WHERE u."id" = s."userId" AND u."faction" = $1
          AND jsonb_typeof(s."runtimeSystems") = 'object'
          AND s."runtimeSystems" ? 'TACHYON_SCANNER'`,
      [EMPIRE],
    );

    const plans: ColonyPlan[] = await runner.query(
      `SELECT p."id", p."userId", p."shipClassId", p."moduleSelections", p."moduleTypes",
              p."moduleCommodityIds", p."signature"
         FROM "colony_ship_buildplans" p
         JOIN "users" u ON u."id" = p."userId"
        WHERE u."faction" = $1 AND p."moduleSelections" @> $2::jsonb
        ORDER BY p."id"`,
      [EMPIRE, SCANNER_SELECTION],
    );
    for (const plan of plans) {
      const selections = plan.moduleSelections.filter(
        (selection) => selection.commodityId !== TACHYON_SCANNER_ID,
      );
      const signature = buildplanSignature(plan.shipClassId, selections);
      // A stripped plan may duplicate an existing plan of the owner: keep that one and repoint references.
      const [duplicate] = await runner.query(
        `SELECT "id" FROM "colony_ship_buildplans"
          WHERE "userId" = $1 AND "signature" = $2 AND "id" <> $3`,
        [plan.userId, signature, plan.id],
      );
      if (duplicate) {
        await runner.query(
          `UPDATE "colony_ship_build_queue" SET "buildPlanId" = $2 WHERE "buildPlanId" = $1`,
          [plan.id, duplicate.id],
        );
        await runner.query(`UPDATE "spacecraft" SET "buildPlanId" = $2 WHERE "buildPlanId" = $1`, [
          plan.id,
          duplicate.id,
        ]);
        await runner.query(`DELETE FROM "colony_ship_buildplans" WHERE "id" = $1`, [plan.id]);
        continue;
      }
      await runner.query(
        `UPDATE "colony_ship_buildplans"
            SET "moduleSelections" = $2::jsonb, "moduleTypes" = $3::jsonb,
                "moduleCommodityIds" = $4::jsonb, "signature" = $5
          WHERE "id" = $1`,
        [
          plan.id,
          JSON.stringify(selections),
          JSON.stringify(plan.moduleTypes.filter((type) => type !== TACHYON_MODULE_TYPE)),
          JSON.stringify(plan.moduleCommodityIds.filter((id) => id !== TACHYON_SCANNER_ID)),
          signature,
        ],
      );
    }

    // Admin standard plans of empire classes would otherwise become unbuildable for imperials.
    await runner.query(
      `UPDATE "admin_ship_buildplans" p
          SET "moduleSelections" = (
                SELECT COALESCE(jsonb_agg(s ORDER BY ord), '[]'::jsonb)
                  FROM jsonb_array_elements(p."moduleSelections") WITH ORDINALITY AS e(s, ord)
                 WHERE (s->>'commodityId')::int <> $2)
         FROM "ship_class_defs" c
         JOIN "factions" f ON f."id" = c."factionId"
        WHERE c."id" = p."shipClassId" AND f."key" = $1
          AND p."moduleSelections" @> $3::jsonb`,
      [EMPIRE, TACHYON_SCANNER_ID, SCANNER_SELECTION],
    );
  }

  async down(): Promise<void> {
    // Irreversible: removed modules and buildplan entries are not restored.
  }
}
