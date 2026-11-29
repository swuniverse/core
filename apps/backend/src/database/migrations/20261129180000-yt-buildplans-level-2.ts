import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The YT-1300 / YT-3100 hull (STU rump 6701) takes module levels 2 to 4 only, but their standard
 * buildplans were created with level 1 modules, so buying them at the Hutt post failed with
 * "Matrix-Panzerung (Klasse 1) does not fit Hülle". The plans move to the level 2 equivalents.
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
  'freighter-weapons-1': 10702,
};
const CLASS_KEYS = ['NEUTRAL_FREIGHTER_YT1300', 'NEUTRAL_FREIGHTER_YT3100'];

export class YtBuildplansLevel220261129180000 implements MigrationInterface {
  name = 'YtBuildplansLevel220261129180000';

  async up(runner: QueryRunner): Promise<void> {
    const plans: Array<{ id: number; moduleSelections: Array<{ slotId: string; commodityId: number }> }> = await runner.query(
      `SELECT p."id", p."moduleSelections" FROM "admin_ship_buildplans" p
         JOIN "ship_class_defs" c ON c."id" = p."shipClassId" WHERE c."key" = ANY($1)`,
      [CLASS_KEYS],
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
    // Level 1 modules do not fit the hull; nothing to restore.
  }
}
