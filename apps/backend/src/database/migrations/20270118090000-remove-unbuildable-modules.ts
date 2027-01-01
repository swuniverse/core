import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Modules that never had a fabrication item, so no player could ever build them. */
export const REMOVED_MODULES = [
  'Standard-Frachtraum',
  'Verstärkter Frachtraum',
  'Standard-Lebenserhaltung',
  'Erweiterte Lebenserhaltung',
  'Standard-Scanner',
  'Militär-Scanner',
  'Elite-Aufklärer',
  'Militär-Hyperantrieb',
  'Leichter Hypermaterie-Reaktor',
  'Ionenkanone',
  'Protonenraketen-System',
  'Standard-Traktorstrahl',
  'Peilsender',
  'Hypermaterie-Transferkoppler',
];

/**
 * Old starter ships still carry some of them. Where the module drives a ship system, the buildable
 * counterpart takes its place, unless the ship already has one of the `present` modules.
 */
const REPLACEMENTS: Array<{ from: string[]; to: string; present: string[] }> = [
  { from: ['Standard-Scanner', 'Militär-Scanner', 'Elite-Aufklärer'], to: 'Sensorphalanx', present: ['Sensorphalanx'] },
  { from: ['Militär-Hyperantrieb'], to: 'Standard-Hyperantrieb', present: ['Standard-Hyperantrieb', 'Allianz-Hyperantrieb'] },
  { from: ['Leichter Hypermaterie-Reaktor'], to: 'Hypermaterie-Reaktor', present: ['Hypermaterie-Reaktor', 'Allianz-Hypermaterie-Reaktor'] },
  { from: ['Ionenkanone'], to: 'Leichter Turbolaser', present: ['Leichter Turbolaser', 'Schwerer Turbolaser'] },
  {
    from: ['Protonenraketen-System'],
    to: 'Protonentorpedo-Werfer',
    present: ['Protonentorpedo-Werfer', 'Mehrfach-Torpedorampe', 'Imperiale Torpedorampe'],
  },
];

export class RemoveUnbuildableModules1800259200000 implements MigrationInterface {
  name = 'RemoveUnbuildableModules1800259200000';

  async up(runner: QueryRunner): Promise<void> {
    for (const { from, to, present } of REPLACEMENTS) {
      await runner.query(
        `UPDATE "spacecraft_modules" SET "moduleType" = $2
          WHERE "id" IN (
            SELECT min(m."id") FROM "spacecraft_modules" m
             WHERE m."moduleType" = ANY($1::text[])
               AND NOT EXISTS (
                 SELECT 1 FROM "spacecraft_modules" other
                  WHERE other."spacecraftId" = m."spacecraftId" AND other."moduleType" = ANY($3::text[]))
             GROUP BY m."spacecraftId")`,
        [from, to, present],
      );
    }
    await runner.query(`DELETE FROM "spacecraft_modules" WHERE "moduleType" = ANY($1::text[])`, [REMOVED_MODULES]);
    await runner.query(`DELETE FROM "module_defs" WHERE "name" = ANY($1::text[])`, [REMOVED_MODULES]);
  }

  async down(): Promise<void> {
    // Irreversible: the removed definitions and installed modules are not restored.
  }
}
