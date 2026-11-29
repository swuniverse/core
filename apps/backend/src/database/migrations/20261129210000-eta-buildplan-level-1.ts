import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Eta shuttle is a de-facto fighter like Hawk, Sentinel and Icarus (built at the spaceport):
 * module level 1 only (game-data rump 6703 now 1..1), so its standard buildplan goes back to level 1.
 */
const LEVEL_1: Record<string, number> = {
  'freighter-hull-1': 10101,
  'freighter-shields-1': 10201,
  'freighter-computer-1': 11901,
  'freighter-sublight-engine-1': 10401,
  'freighter-sensors-1': 10601,
  'freighter-hyperdrive-1': 10901,
  'freighter-reactor-core-1': 10501,
  'freighter-special-1': 10301,
  'freighter-weapons-1': 10731,
};

export class EtaBuildplanLevel120261129210000 implements MigrationInterface {
  name = 'EtaBuildplanLevel120261129210000';

  async up(runner: QueryRunner): Promise<void> {
    const plans: Array<{ id: number; moduleSelections: Array<{ slotId: string; commodityId: number }> }> = await runner.query(
      `SELECT p."id", p."moduleSelections" FROM "admin_ship_buildplans" p
         JOIN "ship_class_defs" c ON c."id" = p."shipClassId" WHERE c."key" = 'EMPIRE_FREIGHTER_ETA'`,
    );
    for (const plan of plans) {
      const selections = plan.moduleSelections.map((selection) => ({
        ...selection,
        commodityId: LEVEL_1[selection.slotId] ?? selection.commodityId,
      }));
      await runner.query(`UPDATE "admin_ship_buildplans" SET "moduleSelections" = $2 WHERE "id" = $1`, [plan.id, JSON.stringify(selections)]);
    }
  }

  async down(): Promise<void> {
    // Level 1 is the intended fighter-like fit; nothing to restore.
  }
}
