import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Stand von DOME_TERRAIN_TILES (shared/colony/dome.ts) zum Zeitpunkt der Migration. */
export const DOME_TERRAIN_TILES = ['G612', 'G6A2', 'G6B2', 'G6C2', 'G6D2'];

/**
 * Terraforming hat bisher das Kuppel-Flag stehen lassen, z.B. auf einem zu
 * Baugrund aufgefuellten Krater. Kuppeln gibt es nur auf Kuppel-Terrain.
 */
export class ClearDomesOffDomeTerrain20270105090000 implements MigrationInterface {
  name = 'ClearDomesOffDomeTerrain20270105090000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "colony_fields" SET "hasDome" = false, "domeFinishesAt" = NULL
       WHERE ("hasDome" OR "domeFinishesAt" IS NOT NULL)
         AND ("terrainTileId" IS NULL OR NOT ("terrainTileId" = ANY($1)))`,
      [DOME_TERRAIN_TILES],
    );
  }

  async down(): Promise<void> {
    // Datenreparatur; nichts rueckgaengig zu machen.
  }
}
