import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';

type FactionDefinition = {
  key: string;
  name: string;
  colorPrimary: string;
  colorSecondary: string;
  homeZone: string | null;
  starterProfileKey: string | null;
  startResearchTechId: number | null;
  startBuildingId: number | null;
  isSelectable?: boolean;
};

/** Stored faction defaults and research roots replace missing-row startup repair. */
export class CatalogRoots20261230090000 implements MigrationInterface {
  name = 'CatalogRoots1798621200000';
  async up(runner: QueryRunner): Promise<void> {
    const data = JSON.parse(
      readFileSync(join(__dirname, 'support/catalog-roots-v1.json'), 'utf8'),
    ) as {
      roots: Array<{ faction: string; techIds: number[] }>;
      factions: FactionDefinition[];
    };
    for (const faction of data.factions) {
      await runner.query(
        `INSERT INTO factions (key,name,"colorPrimary","colorSecondary","homeZone","starterProfileKey","startResearchTechId","startBuildingId","isSelectable")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (key) DO NOTHING`,
        [
          faction.key,
          faction.name,
          faction.colorPrimary,
          faction.colorSecondary,
          faction.homeZone,
          faction.starterProfileKey,
          faction.startResearchTechId,
          faction.startBuildingId,
          faction.isSelectable ?? true,
        ],
      );
      await runner.query(
        `INSERT INTO faction_modifiers ("factionId","researchMultiplier")
        SELECT id,1 FROM factions f WHERE key=$1 AND NOT EXISTS (SELECT 1 FROM faction_modifiers m WHERE m."factionId"=f.id)`,
        [faction.key],
      );
    }
    await runner.query(`CREATE TABLE tech_root_profiles (faction text PRIMARY KEY REFERENCES factions(key) ON DELETE RESTRICT)`);
    await runner.query(`CREATE TABLE tech_roots (
      faction text NOT NULL REFERENCES factions(key) ON DELETE RESTRICT,
      position integer NOT NULL CHECK (position >= 0),
      "techId" integer NOT NULL REFERENCES tech_defs(id) ON DELETE RESTRICT,
      PRIMARY KEY (faction,position), UNIQUE (faction,"techId")
    )`);
    for (const root of data.roots) {
      await runner.query('INSERT INTO tech_root_profiles(faction) VALUES($1)', [root.faction]);
      for (let position = 0; position < root.techIds.length; position++)
        await runner.query(
          'INSERT INTO tech_roots (faction,position,"techId") VALUES ($1,$2,$3)',
          [root.faction, position, root.techIds[position]],
        );
    }
    await runner.query(`UPDATE ship_class_defs c SET "factionId"=f.id FROM factions f
      WHERE c."factionKey"=f.key AND c."factionId" IS DISTINCT FROM f.id`);
  }

  async down(): Promise<void> {
    throw new Error(
      'DB-Katalog und Spielstände zusammen aus dem gesicherten Stand wiederherstellen',
    );
  }
}
