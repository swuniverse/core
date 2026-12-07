import { MigrationInterface, QueryRunner } from 'typeorm';
import {
  computeBonusMarkerBackfill,
  loadMigrationFieldCategories,
} from './support/swu-bonus-marker-backfill';

/**
 * SWU-Kolonien, die vor 20261004130000 (Spalte "bonusMarker") gegruendet
 * wurden, haben nie Bonus-Marker bekommen - ihre Bonusfelder wirkten daher
 * nicht. Erzeugt die Marker mit dem Gruendungs-Seed nach. Nur Kolonien ohne
 * jeden Marker, damit erneutes Ausfuehren nichts doppelt setzt.
 */
export class BackfillColonyFieldBonusMarkers20261210110000
  implements MigrationInterface
{
  name = 'BackfillColonyFieldBonusMarkers20261210110000';

  async up(runner: QueryRunner): Promise<void> {
    const colonies: Array<{
      id: number;
      userId: number;
      celestialObjectId: number;
      swuZoneSlot: number;
      name: string | null;
      objectType: number;
      swuRotation: string | null;
      swuRing: boolean | null;
      classId: number | null;
    }> = await runner.query(`
      SELECT c."id", c."userId", c."celestialObjectId", c."swuZoneSlot",
             o."name", o."objectType", o."swuRotation", o."swuRing", o."classId"
        FROM "colonies" c
        JOIN "celestial_objects" o ON o."id" = c."celestialObjectId"
       WHERE c."swuZoneSlot" IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM "colony_fields" f
            WHERE f."colonyId" = c."id" AND f."bonusMarker" IS NOT NULL
         )`);
    if (colonies.length === 0) return;

    const classify = loadMigrationFieldCategories();
    for (const colony of colonies) {
      const fields: Array<{
        id: number;
        fieldIndex: number;
        layer: string;
        terrainTileId: string | null;
      }> = await runner.query(
        `SELECT "id", "fieldIndex", "layer", "terrainTileId"
           FROM "colony_fields"
          WHERE "colonyId" = $1 AND "layer" IN ('SURFACE', 'UNDERGROUND')`,
        [colony.id],
      );
      const updates = computeBonusMarkerBackfill(
        {
          userId: colony.userId,
          celestialObjectId: colony.celestialObjectId,
          swuZoneSlot: colony.swuZoneSlot,
          object: {
            name: colony.name,
            objectType: colony.objectType,
            swuRotation: colony.swuRotation,
            swuRing: colony.swuRing,
            classId: colony.classId,
          },
        },
        fields,
        classify,
      );
      for (const update of updates) {
        await runner.query(
          `UPDATE "colony_fields" SET "bonusMarker" = $1 WHERE "id" = $2`,
          [update.marker, update.fieldId],
        );
      }
    }
  }

  async down(): Promise<void> {
    // Nachgetragene Marker sind von gruendungs-vergebenen nicht unterscheidbar.
  }
}
