import { MigrationInterface, QueryRunner } from 'typeorm';
import { purgeColonies } from '../../modules/colony/colony-purge';

/**
 * Aufgegebene Asteroiden werden seit dem Reset-Fix beim Aufgeben geloescht, damit die naechste
 * Besiedlung eine frische Oberflaeche (Krater, Wrack) bekommt. Diese Migration raeumt die bereits
 * vorhandenen Ruinen auf. Auch die Lagerstaetten (asteroid_resource_deposits) dieser Asteroiden werden zurueckgesetzt.
 */
export class PurgeAbandonedAsteroidColonies20261204140000 implements MigrationInterface {
  name = 'PurgeAbandonedAsteroidColonies20261204140000';

  async up(runner: QueryRunner): Promise<void> {
    const rows: Array<{ id: number; celestialObjectId: number }> = await runner.query(
      `SELECT c."id", c."celestialObjectId" FROM "colonies" c
         JOIN "celestial_objects" o ON o."id" = c."celestialObjectId"
        WHERE c."isAbandoned" = true AND o."objectType" = 3`,
    );
    await runner.query(
      `DELETE FROM "asteroid_resource_deposits" WHERE "celestialObjectId" = ANY($1)`,
      [rows.map((row) => row.celestialObjectId)],
    );
    await purgeColonies(runner.manager, rows.map((row) => row.id));
  }

  async down(): Promise<void> {
    // Geloeschte Ruinen werden bei der naechsten Besiedlung neu erzeugt.
  }
}
