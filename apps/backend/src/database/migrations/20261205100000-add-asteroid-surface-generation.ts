import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fuegt "celestial_objects"."surfaceGeneration" hinzu: Reset-Zaehler der Asteroiden-Oberflaeche,
 * Teil des Oberflaechen-Seeds. Bestehende Asteroiden starten bei 1, damit der Seed nicht mit dem
 * der frueheren (nun geloeschten) Oberflaeche uebereinstimmt.
 */
export class AddAsteroidSurfaceGeneration20261205100000 implements MigrationInterface {
  name = 'AddAsteroidSurfaceGeneration20261205100000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "celestial_objects" ADD COLUMN IF NOT EXISTS "surfaceGeneration" integer NOT NULL DEFAULT 0`,
    );
    await runner.query(`UPDATE "celestial_objects" SET "surfaceGeneration" = 1 WHERE "objectType" = 3`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "celestial_objects" DROP COLUMN IF EXISTS "surfaceGeneration"`);
  }
}
