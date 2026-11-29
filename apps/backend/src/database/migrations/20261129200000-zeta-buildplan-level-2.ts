import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Zeta, GR-75, BFF-1, MOSE and the YT freighters count as corvette-like hulls: module levels 1 to 3
 * with level 2 as the base (game-data stu-rump-module-rules). The Zeta standard buildplan still
 * carried level 1 modules; it moves to the level 2 equivalents like the other freighters did.
 */
const LEVEL_2: Record<string, number> = {
  'freighter-hull-1': 10102,
  'freighter-shields-1': 10202,
  'freighter-computer-1': 11902,
  'freighter-sublight-engine-1': 10402,
  'freighter-sensors-1': 10602,
  'freighter-hyperdrive-1': 10902,
  'freighter-reactor-core-1': 10502,
  'freighter-special-1': 10302,
  'freighter-weapons-1': 10732,
};

export class ZetaBuildplanLevel220261129200000 implements MigrationInterface {
  name = 'ZetaBuildplanLevel220261129200000';

  async up(runner: QueryRunner): Promise<void> {
    const plans: Array<{ id: number; moduleSelections: Array<{ slotId: string; commodityId: number }> }> = await runner.query(
      `SELECT p."id", p."moduleSelections" FROM "admin_ship_buildplans" p
         JOIN "ship_class_defs" c ON c."id" = p."shipClassId" WHERE c."key" = 'EMPIRE_FREIGHTER_ZETA'`,
    );
    for (const plan of plans) {
      const selections = plan.moduleSelections.map((selection) => ({
        ...selection,
        commodityId: LEVEL_2[selection.slotId] ?? selection.commodityId,
      }));
      await runner.query(`UPDATE "admin_ship_buildplans" SET "moduleSelections" = $2 WHERE "id" = $1`, [plan.id, JSON.stringify(selections)]);
    }
  }

  async down(): Promise<void> {
    // Level 2 is the intended base level; nothing to restore.
  }
}
