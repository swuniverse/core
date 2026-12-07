import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildingImage } from './assets';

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

describe('FZ1 building artwork', () => {
  it('resolves both time states to existing artwork for every inventoried ID', () => {
    for (const { source, ids, keepDay } of inventory) {
      const sprite = source.startsWith('ore/') ? source.slice(4) : ids[0];
      for (const timeState of ['day', 'night'] as const) {
        const collection = keepDay
          ? 'swu-fz1-bestand-refresh'
          : 'swu-fz1-refresh';
        const variant = timeState === 'day' ? 'tag' : 'nacht';
        const path = `generated/${collection}/sprites/${sprite}-${variant}.png`;
        expect(existsSync(join(assetRoot, path)), path).toBe(true);
        for (const id of ids) {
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
