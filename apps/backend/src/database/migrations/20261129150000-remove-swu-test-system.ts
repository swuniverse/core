import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes the SWU test system (landmark `swu-test-system`, one body per planet archetype).
 *
 * Its galaxy field stays as ordinary space (the field row only loses its system link), so the
 * supply post and NPC fleet stationed there are untouched. Ships, pods, wrecks and buoys inside
 * the system are moved to the galaxy field first, since their locations cascade with the system.
 * Aborts if a colony or a trade post depends on the system. The planet archetypes that existed
 * only here (Sumpf, Savanne, Gebirgswelt, Archipel) are intentionally retired for now.
 */
const TEST_SYSTEM_KEY = 'swu-test-system';

export class RemoveSwuTestSystem20261129150000 implements MigrationInterface {
  name = 'RemoveSwuTestSystem20261129150000';

  async up(runner: QueryRunner): Promise<void> {
    const systems: Array<{ id: number }> = await runner.query(
      `SELECT "id" FROM "star_systems" WHERE "landmarkKey" = $1`,
      [TEST_SYSTEM_KEY],
    );
    for (const { id } of systems) {
      const colonies = await runner.query(`SELECT 1 FROM "colonies" WHERE "starSystemId" = $1 LIMIT 1`, [id]);
      if (colonies.length) throw new Error(`Test system ${id} has colonies; refusing to remove it`);
      const posts = await runner.query(
        `SELECT 1 FROM "trade_posts" p JOIN "space_locations" l ON l."id" = p."locationId"
         JOIN "system_fields" f ON f."id" = l."systemFieldId" WHERE f."starSystemId" = $1 LIMIT 1`,
        [id],
      );
      if (posts.length) throw new Error(`Test system ${id} contains a trade post; refusing to remove it`);

      const target: Array<{ id: number }> = await runner.query(
        `SELECT l."id" FROM "space_locations" l JOIN "galaxy_fields" g ON g."id" = l."galaxyFieldId"
         WHERE g."starSystemId" = $1 LIMIT 1`,
        [id],
      );
      if (target.length) {
        for (const table of ['spacecraft', 'escape_pods', 'spacecraft_wrecks', 'spacecraft_buoys']) {
          await runner.query(
            `UPDATE "${table}" SET "locationId" = $2 WHERE "locationId" IN (
               SELECT l."id" FROM "space_locations" l JOIN "system_fields" f ON f."id" = l."systemFieldId"
               WHERE f."starSystemId" = $1)`,
            [id, target[0].id],
          );
        }
      }

      // celestial_class_discoveries keep their rows: they count per player and type, not per object.
      await runner.query(`DELETE FROM "colony_scans" WHERE "starSystemId" = $1`, [id]);
      await runner.query(`DELETE FROM "spacecraft_scan_results" WHERE "starSystemId" = $1`, [id]);
      await runner.query(`DELETE FROM "game_events" WHERE "systemId" = $1`, [id]);
      await runner.query(`DELETE FROM "star_systems" WHERE "id" = $1`, [id]);
    }
  }

  async down(): Promise<void> {
    // The test system can be regenerated with the admin tool; nothing to restore.
  }
}
