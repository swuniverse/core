import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Armour and shields used to add fixed points: +83 % on a fighter, +3 % on a star destroyer. Their values are
 * now percent of the ship class at the standard level (SpacecraftStatsService `percentOfHull`).
 */
const HULL_PERCENT: Record<string, number> = {
  'Matrix-Panzerung': 5,
  'Ablative Matrix-Panzerung': 4,
  'Durastahl-Panzerung': 10,
  'Ablative Durastahl-Panzerung': 8,
  'Beskar-Panzerung': 15,
  'Ablative Beskar-Panzerung': 13,
};
const SHIELD_PERCENT: Record<string, number> = {
  'Standard-Deflektorschild': 10,
  'Verstärkter Deflektorschild': 15,
  'Militär-Deflektorschild': 20,
};

export class ArmourAndShieldsInPercent1800345600000 implements MigrationInterface {
  name = 'ArmourAndShieldsInPercent1800345600000';

  async up(runner: QueryRunner): Promise<void> {
    await this.set(runner, 'module_public_values', 'baseHullPoints', HULL_PERCENT);
    await this.set(runner, 'module_secret_values', 'baseShieldStrength', SHIELD_PERCENT);
  }

  async down(runner: QueryRunner): Promise<void> {
    await this.set(runner, 'module_public_values', 'baseHullPoints', {
      'Matrix-Panzerung': 20,
      'Ablative Matrix-Panzerung': 18,
      'Durastahl-Panzerung': 30,
      'Ablative Durastahl-Panzerung': 27,
      'Beskar-Panzerung': 45,
      'Ablative Beskar-Panzerung': 40,
    });
    await this.set(runner, 'module_secret_values', 'baseShieldStrength', {
      'Standard-Deflektorschild': 20,
      'Verstärkter Deflektorschild': 35,
      'Militär-Deflektorschild': 50,
    });
  }

  private async set(runner: QueryRunner, table: string, column: string, values: Record<string, number>): Promise<void> {
    for (const [name, value] of Object.entries(values))
      await runner.query(`UPDATE "${table}" SET "${column}" = $2 WHERE "name" = $1`, [name, value]);
  }
}
