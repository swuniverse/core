import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Same fix for the faction freighters sold at the supply posts: their hulls (GR-75, BFF-1, Eta, MOSE)
 * take module levels 2 to 4 only, while the standard buildplans carry level 1 modules. The plans move
 * to the level 2 equivalents; the energy weapon keeps the faction of the hull (Blaster / Turbolaser).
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
const CLASS_KEYS = ['REBEL_FREIGHTER_GR75', 'REBEL_FREIGHTER_BFF1', 'EMPIRE_FREIGHTER_ETA', 'EMPIRE_FREIGHTER_MOSE'];
const EMPIRE_TURBOLASER_2 = 10732;

export class FactionFreighterBuildplansLevel220261129190000 implements MigrationInterface {
  name = 'FactionFreighterBuildplansLevel220261129190000';

  async up(runner: QueryRunner): Promise<void> {
    const plans: Array<{ id: number; key: string; moduleSelections: Array<{ slotId: string; commodityId: number }> }> = await runner.query(
      `SELECT p."id", c."key", p."moduleSelections" FROM "admin_ship_buildplans" p
         JOIN "ship_class_defs" c ON c."id" = p."shipClassId" WHERE c."key" = ANY($1)`,
      [CLASS_KEYS],
    );
    for (const plan of plans) {
      const selections = plan.moduleSelections.map((selection) => ({
        ...selection,
        commodityId:
          selection.slotId === 'freighter-weapons-1' && plan.key.startsWith('EMPIRE')
            ? EMPIRE_TURBOLASER_2
            : (LEVEL_2[selection.slotId] ?? selection.commodityId),
      }));
      await runner.query(`UPDATE "admin_ship_buildplans" SET "moduleSelections" = $2 WHERE "id" = $1`, [plan.id, JSON.stringify(selections)]);
    }
  }

  async down(): Promise<void> {
    // Level 1 modules do not fit the hull; nothing to restore.
  }
}
