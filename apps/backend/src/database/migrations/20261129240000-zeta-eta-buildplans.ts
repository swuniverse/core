import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Zeta (Starfrachter): built at the airfield, then designed in the spaceport yard with level 1 modules.
 * Eta (großer Schnellfrachter, Ausschlussforschung zur MOSE): corvette yard, base module level 2.
 * The standard buildplans follow: Zeta level 1, Eta level 2.
 */
const FIT = (level: 1 | 2, weapon: number): Record<string, number> => ({
  'freighter-hull-1': 10100 + level,
  'freighter-shields-1': 10200 + level,
  'freighter-computer-1': 11900 + level,
  'freighter-sublight-engine-1': 10400 + level,
  'freighter-sensors-1': 10600 + level,
  'freighter-hyperdrive-1': 10900 + level,
  'freighter-reactor-core-1': 10500 + level,
  'freighter-special-1': 10300 + level,
  'freighter-weapons-1': weapon,
});
const FITS: Record<string, Record<string, number>> = {
  EMPIRE_FREIGHTER_ZETA: FIT(1, 10731),
  EMPIRE_FREIGHTER_ETA: FIT(2, 10732),
};

export class ZetaEtaBuildplans20261129240000 implements MigrationInterface {
  name = 'ZetaEtaBuildplans20261129240000';

  async up(runner: QueryRunner): Promise<void> {
    for (const [key, fit] of Object.entries(FITS)) {
      const plans: Array<{ id: number; moduleSelections: Array<{ slotId: string; commodityId: number }> }> = await runner.query(
        `SELECT p."id", p."moduleSelections" FROM "admin_ship_buildplans" p
           JOIN "ship_class_defs" c ON c."id" = p."shipClassId" WHERE c."key" = $1`,
        [key],
      );
      for (const plan of plans) {
        const selections = plan.moduleSelections.map((selection) => ({ ...selection, commodityId: fit[selection.slotId] ?? selection.commodityId }));
        await runner.query(`UPDATE "admin_ship_buildplans" SET "moduleSelections" = $2 WHERE "id" = $1`, [plan.id, JSON.stringify(selections)]);
      }
    }
  }

  async down(): Promise<void> {
    // Intended fits; nothing to restore.
  }
}
