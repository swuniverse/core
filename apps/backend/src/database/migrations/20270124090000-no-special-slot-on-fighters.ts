import { createHash } from 'node:crypto';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The special slot of the fighter layout: only these fighters and shuttles have it. */
const SLOT_ID = 'fighter-cargo-1';
const CLASSES = [
  'REBEL_FIGHTER_X_WING', 'REBEL_FIGHTER_Y_WING', 'REBEL_FIGHTER_B_WING',
  'EMPIRE_FIGHTER_TIE_LN', 'EMPIRE_FIGHTER_TIE_INTERCEPTOR', 'EMPIRE_FIGHTER_TIE_SA',
  'SALVAGE_FIGHTER_N1', 'SALVAGE_FIGHTER_ARC_170', 'SALVAGE_FIGHTER_ETA_2', 'SALVAGE_FIGHTER_DELTA_7',
  'SALVAGE_FIGHTER_VULTURE_DROID', 'SALVAGE_FIGHTER_VULTURE_B_DROID',
  'REBEL_SHUTTLE_U_WING', 'EMPIRE_SHUTTLE_LAMBDA', 'SALVAGE_SHUTTLE_SHEATHIPEDE',
];

type Selection = { slotId: string; commodityId: number };
type Plan = { id: number; userId: number | null; shipClassId: number; moduleSelections: Selection[]; moduleCommodityIds: number[] };

// Same algorithm as ShipbuildingCoreService.signature; the stored jsonb key order is restored first.
function signature(shipClassId: number, selections: Selection[]): string {
  const moduleSelections = selections
    .map(({ slotId, commodityId }) => ({ slotId, commodityId }))
    .sort((a, b) => a.slotId.localeCompare(b.slotId));
  return createHash('sha256').update(JSON.stringify({ shipClassId, moduleSelections })).digest('hex');
}

/**
 * Fighters and shuttles carry no special modules. Saved buildplans drop theirs so they stay buildable. Ships in
 * service keep the module until their next refit, and running orders finish as ordered.
 */
export class NoSpecialSlotOnFighters1800777600000 implements MigrationInterface {
  name = 'NoSpecialSlotOnFighters1800777600000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM ship_class_slots WHERE "slotId" = $1 AND "shipClassKey" = ANY($2)`, [SLOT_ID, CLASSES]);

    const affected = `p."shipClassId" IN (SELECT id FROM ship_class_defs WHERE key = ANY($1)) AND p."moduleSelections" @> $2::jsonb`;
    const params = [CLASSES, JSON.stringify([{ slotId: SLOT_ID }])];
    const plans: Plan[] = await q.query(
      `SELECT p.id, p."userId", p."shipClassId", p."moduleSelections", p."moduleCommodityIds"
         FROM colony_ship_buildplans p WHERE ${affected} ORDER BY p.id`, params);
    for (const plan of plans) await this.strip(q, plan);

    await q.query(
      `UPDATE admin_ship_buildplans p SET "moduleSelections" = (
         SELECT COALESCE(jsonb_agg(s ORDER BY ord), '[]'::jsonb)
           FROM jsonb_array_elements(p."moduleSelections") WITH ORDINALITY AS e(s, ord) WHERE s->>'slotId' <> $3)
       WHERE ${affected}`, [...params, SLOT_ID]);
  }

  async down(q: QueryRunner): Promise<void> {
    // The slots come back; the modules dropped from buildplans do not.
    await q.query(
      `INSERT INTO ship_class_slots ("shipClassKey", "slotId", "moduleCategory", label, "anchorX", "anchorY", "calloutSide", "order")
       SELECT "shipClassKey", $1, 'SPECIAL', 'Spezial 1', 42, 70, 'left', 10
         FROM ship_class_slot_rules WHERE "shipClassKey" = ANY($2)
       ON CONFLICT DO NOTHING`, [SLOT_ID, CLASSES]);
  }

  private async strip(q: QueryRunner, plan: Plan): Promise<void> {
    const selections = plan.moduleSelections.filter(({ slotId }) => slotId !== SLOT_ID);
    const hash = signature(plan.shipClassId, selections);
    // A stripped plan may equal another plan of the owner: keep that one and repoint ships and orders.
    const [same] = await q.query(
      `SELECT id FROM colony_ship_buildplans WHERE "userId" = $1 AND signature = $2 AND id <> $3`, [plan.userId, hash, plan.id]);
    if (same) {
      for (const table of ['colony_ship_build_queue', 'spacecraft'])
        await q.query(`UPDATE ${table} SET "buildPlanId" = $2 WHERE "buildPlanId" = $1`, [plan.id, same.id]);
      await q.query('DELETE FROM colony_ship_buildplans WHERE id = $1', [plan.id]);
      return;
    }
    const removed = plan.moduleSelections.filter(({ slotId }) => slotId === SLOT_ID).map(({ commodityId }) => commodityId);
    await q.query(
      `UPDATE colony_ship_buildplans
          SET "moduleSelections" = $2::jsonb, "moduleCommodityIds" = $3::jsonb, signature = $4,
              "moduleTypes" = "moduleTypes" - ARRAY(
                SELECT "moduleType"::text FROM fabrication_items WHERE "outputCommodityId" = ANY($5) AND "moduleType" IS NOT NULL)
        WHERE id = $1`,
      [plan.id, JSON.stringify(selections), JSON.stringify(plan.moduleCommodityIds.filter((id) => !removed.includes(id))), hash, removed]);
  }
}
