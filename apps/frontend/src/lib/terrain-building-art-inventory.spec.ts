import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { buildingImage, hasFixedBuildingImage } from './assets';
import { TERRAIN_BUILDING_ART_ENABLED } from './terrain-building-art.generated';
import type { BuildingArtContext } from './building-art-environment';

const assetRoot = join(import.meta.dirname, '../../../../assets');
const differentiationRoot = join(
  assetRoot,
  'generated/swu-building-differentiation-v1',
);
const inventory: {
  families: Array<{ ids: number[]; key: string }>;
  jobs: Array<{
    id: string;
    environment: 'default' | 'water' | 'deepwater';
    ids: number[];
    key: string;
    status: string;
  }>;
} = JSON.parse(
  readFileSync(
    join(assetRoot, 'generated/swu-terrain-fz1-v3/inventory.json'),
    'utf8',
  ),
);
const overrides: Array<{
  id: string;
  prefix?: string;
  sha256: Record<string, string>;
}> = JSON.parse(
  readFileSync(join(differentiationRoot, 'exports.json'), 'utf8'),
);

const buildingIds = JSON.parse(readFileSync(join(assetRoot, '../apps/backend/src/database/migrations/support/swu-catalog-ids.json'), 'utf8')).building.map as Record<string,number>;
const currentAsset = (value: string) => value.replace(/\d{8,}/g, id => String(buildingIds[id] ?? id));
for (const job of inventory.jobs) {job.ids = job.ids.map(id => buildingIds[id] ?? id); job.id = currentAsset(job.id);}
for (const family of inventory.families) family.ids = family.ids.map(id => buildingIds[id] ?? id);
for (const row of overrides) {row.sha256 = Object.fromEntries(Object.entries(row.sha256).map(([key,value]) => [currentAsset(key),value])); row.id = currentAsset(row.id); if(row.prefix) row.prefix = currentAsset(row.prefix);}

describe('complete terrain artwork collection', () => {
  it('activates only a fully approved matrix', () => {
    expect(TERRAIN_BUILDING_ART_ENABLED).toBe(true);
    expect(
      inventory.jobs
        .filter((job) => job.environment === 'deepwater')
        .map((job) => job.key)
        .sort(),
    ).toEqual(inventory.families.map((family) => family.key).sort());
    for (const job of inventory.jobs)
      expect(job.status, job.id).toBe('approved');
  });

  it('resolves every declared family, field environment and time state to its actual file', () => {
    for (const job of inventory.jobs) {
      const context: BuildingArtContext =
        job.environment === 'water'
          ? { terrainTileId: 'C410', fieldType: 801000019, layer: 'SURFACE' }
          : job.environment === 'deepwater'
            ? { terrainTileId: 'U401', fieldType: 801000019, layer: 'UNDERGROUND' }
            : job.key.startsWith('851')
              ? { terrainTileId: 'OO10', fieldType: 801000266, layer: 'ORBIT' }
              : { terrainTileId: 'C119', fieldType: 801000001, layer: 'SURFACE' };
      for (const timeState of ['day', 'night'] satisfies Array<
        'day' | 'night'
      >) {
        const state = timeState === 'day' ? 'tag' : 'nacht';
        const path = `generated/swu-terrain-fz1-v3/sprites/${job.id}-${state}.png`;
        expect(existsSync(join(assetRoot, path)), path).toBe(true);
        const override = overrides.find(({ id }) => id === job.id);
        const activePath = override
          ? `generated/swu-building-differentiation-v1/sprites/${override.prefix ?? job.id}-${state}.png`
          : path;
        for (const id of job.ids.filter((id) => !hasFixedBuildingImage(id)))
          expect(
            buildingImage(id, timeState, context),
            `${id} ${job.environment} ${timeState}`,
          ).toBe(`/assets/${activePath}`);
      }
    }
  });

  it('resolves versioned building overrides for every family id and verifies their pixels', () => {
    for (const override of overrides) {
      const [key, environment] = override.id.split('-');
      const family = inventory.families.find((item) => item.key === key);
      const ids = family?.ids ?? [Number(key)];
      expect(ids.every(Number.isSafeInteger), override.id).toBe(true);
      const context: BuildingArtContext =
        environment === 'deepwater'
          ? { terrainTileId: 'U401', fieldType: 801000019, layer: 'UNDERGROUND' }
          : environment === 'water'
            ? { terrainTileId: 'C410', fieldType: 801000019, layer: 'SURFACE' }
            : { terrainTileId: 'C119', fieldType: 801000001, layer: 'SURFACE' };

      for (const timeState of ['day', 'night'] satisfies Array<
        'day' | 'night'
      >) {
        const state = timeState === 'day' ? 'tag' : 'nacht';
        const filename = `${override.prefix ?? override.id}-${state}.png`;
        const path = join(differentiationRoot, 'sprites', filename);
        expect(existsSync(path), filename).toBe(true);
        expect(
          createHash('sha256').update(readFileSync(path)).digest('hex'),
          filename,
        ).toBe(override.sha256[filename]);
        for (const id of ids.filter((id) => !hasFixedBuildingImage(id)))
          expect(
            buildingImage(id, timeState, context),
            `${id} ${override.id} ${timeState}`,
          ).toBe(
            `/assets/generated/swu-building-differentiation-v1/sprites/${filename}`,
          );
      }
    }
  });

  it('keeps the normal housing complex on land and snow while selecting its dedicated aquatic version', () => {
    expect(
      buildingImage(800300013, 'day', {
        terrainTileId: 'C119',
        fieldType: 801000001,
        layer: 'SURFACE',
      }),
    ).toContain(
      'swu-building-differentiation-v1/sprites/800300013-default-v2-tag.png',
    );
    expect(
      buildingImage(800300013, 'day', {
        terrainTileId: 'B140',
        fieldType: 801000019,
        layer: 'SURFACE',
      }),
    ).toContain(
      'swu-building-differentiation-v1/sprites/800300013-default-v2-tag.png',
    );
    expect(
      buildingImage(800300014, 'night', {
        terrainTileId: 'U401',
        fieldType: 801000019,
        layer: 'UNDERGROUND',
      }),
    ).toContain(
      'swu-building-differentiation-v1/sprites/800300013-deepwater-v2-nacht.png',
    );
    expect(
      buildingImage(800300013, 'day', {
        terrainTileId: 'U501',
        fieldType: 801000019,
        layer: 'UNDERGROUND',
      }),
    ).toContain(
      'swu-building-differentiation-v1/sprites/800300013-default-v2-tag.png',
    );
    expect(
      buildingImage(987654321, 'night', {
        terrainTileId: 'U401',
        fieldType: 801000019,
        layer: 'UNDERGROUND',
      }),
    ).toBe('/assets/buildings/987654321.png');
  });
});
