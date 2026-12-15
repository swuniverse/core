import type { MigrationInterface, QueryRunner } from 'typeorm';
export class TerrainCatalogReferences20270101090000 implements MigrationInterface {
  name = 'TerrainCatalogReferences1798794000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE terraforming_defs ADD FOREIGN KEY ("fromFieldType") REFERENCES terrain_tile_defs(key) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED, ADD FOREIGN KEY ("toFieldType") REFERENCES terrain_tile_defs(key) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
      ALTER TABLE field_tile_categories ADD FOREIGN KEY ("_mapKey") REFERENCES terrain_tile_defs(key) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
      ALTER TABLE colony_fields ADD FOREIGN KEY ("terrainTileId") REFERENCES terrain_tile_defs(key) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;`);
  }
  async down(): Promise<void> {
    throw new Error('Restore terrain catalog and game-state backup together');
  }
}
