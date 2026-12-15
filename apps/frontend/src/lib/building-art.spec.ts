import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildingImage, hasFixedBuildingImage } from './assets';
import {
  DEFAULT_WATER_BUILDING_KEYS,
  TERRAIN_BUILDING_ART,
  TERRAIN_BUILDING_ART_ENABLED,
} from './terrain-building-art.generated';

const assetRoot = join(import.meta.dirname, '../../../../assets');
const inventory: Array<{
  source: string;
  ids: number[];
  keepDay: boolean;
}> = JSON.parse(
  readFileSync(
    join(assetRoot, 'generated/swu-fz1-refresh/inventory.json'),
    'utf8',
  ),
);
const buildingIds = JSON.parse(readFileSync(join(assetRoot, '../apps/backend/src/database/migrations/support/swu-catalog-ids.json'), 'utf8')).building.map as Record<string, number>;
for (const row of inventory) row.ids = row.ids.map(id => buildingIds[id] ?? id);

describe('FZ1 building artwork', () => {
  it('resolves both time states to existing artwork for every inventoried ID', () => {
    for (const { source, ids, keepDay } of inventory) {
      const sprite = source.startsWith('ore/') ? source.slice(4) : ids[0];
      for (const timeState of ['day', 'night'] as const) {
        const collection = keepDay
          ? 'swu-fz1-bestand-refresh'
          : 'swu-fz1-refresh';
        const variant = timeState === 'day' ? 'tag' : 'nacht';
        const legacyPath = `generated/${collection}/sprites/${sprite}-${variant}.png`;
        const key = String(sprite);
        const terrainVariants = TERRAIN_BUILDING_ART[key];
        const canonicalOverride = DEFAULT_WATER_BUILDING_KEYS.has(key)
          ? (terrainVariants?.water ?? terrainVariants?.default)
          : terrainVariants?.default;
        const path =
          TERRAIN_BUILDING_ART_ENABLED && canonicalOverride
            ? `${canonicalOverride}-${variant}.png`
            : legacyPath;

        // Keep the established path available for fallback and for disabled
        // registry runs; when enabled, assert the selected canonical route.
        expect(existsSync(join(assetRoot, legacyPath)), legacyPath).toBe(true);
        expect(existsSync(join(assetRoot, path)), path).toBe(true);
        for (const id of ids.filter((id) => !hasFixedBuildingImage(id))) {
          expect(buildingImage(id, timeState).endsWith(`/${path}`)).toBe(true);
        }
      }
    }
  });

  it('keeps the existing fallback for an unknown building', () => {
    expect(buildingImage(987654321, 'night')).toMatch(
      /\/buildings\/987654321\.png$/,
    );
  });
});
