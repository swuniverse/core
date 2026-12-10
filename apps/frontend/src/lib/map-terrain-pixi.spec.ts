import { Assets } from 'pixi.js';
import { loadTerrainTexture } from './map-terrain-pixi';

vi.mock('pixi.js', () => ({
  Assets: { load: vi.fn(async (url: string) => ({ source: url })) },
  Rectangle: class {
    constructor(public x: number, public y: number, public width: number, public height: number) {}
  },
  Texture: class {
    source: unknown;
    frame: unknown;
    constructor(options: { source: unknown; frame: unknown }) {
      Object.assign(this, options);
    }
  },
}));

describe('loadTerrainTexture', () => {
  beforeEach(() => vi.mocked(Assets.load).mockClear());

  it('cuts space background tiles out of one sheet', async () => {
    const texture = await loadTerrainTexture('/assets/map/starmap/0706.png');
    await loadTerrainTexture('/assets/map/starmap/4040.png');

    expect(texture).toMatchObject({
      source: '/assets/map/starmap.webp',
      frame: { x: 150, y: 180, width: 30, height: 30 },
    });
    expect(new Set(vi.mocked(Assets.load).mock.calls.map(([url]) => url))).toEqual(
      new Set(['/assets/map/starmap.webp']),
    );
    expect(await loadTerrainTexture('/assets/map/starmap/0706.png')).toBe(texture);
  });

  it('loads other terrain images on their own', async () => {
    await loadTerrainTexture('/assets/map/100.png');
    expect(Assets.load).toHaveBeenCalledWith('/assets/map/100.png');
  });
});
