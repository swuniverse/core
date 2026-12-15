import { catalogIds, loadRealGameData } from '../game-data/testing/real-game-data';
import { GameDataService } from '../game-data/game-data.service';
import { buildAsteroidSurfaceSnapshot } from './colony-asteroid-surface';

describe('asteroid colony surface', () => {
  let gameData: GameDataService;
  const classId = (sourceId: number) => catalogIds.colonyClass.map[String(sourceId)];
  const snapshot = (classId: number | null, seed = 'colony-1-2') =>
    buildAsteroidSurfaceSnapshot(classId, seed, (tile) =>
      gameData.getCategoriesForTerrainTile(tile),
    );

  beforeAll(() => {
    gameData = loadRealGameData();
  });

  it('returns null for non-asteroid classes', () => {
    expect(snapshot(classId(201))).toBeNull();
    expect(snapshot(null)).toBeNull();
  });

  it.each([701, 705, 709, 716, 718].map(classId))(
    'builds a 6x6 surface for catalog class %i; edge tiles are not buildable',
    (catalogClassId) => {
      const result = snapshot(catalogClassId);
      expect(result?.width).toBe(6);
      expect(result?.fields).toHaveLength(36);
      expect(result!.fields.some((field) => field.selectable)).toBe(true);
      for (const field of result!.fields) {
        if (/^G9[A-F][12]$/.test(field.terrainTileId)) {
          expect(field.selectable).toBe(false);
          expect(gameData.getCategoriesForTerrainTile(field.terrainTileId)).toEqual([]);
        }
      }
    },
  );

  it('treats the wreck tile G910 as a wreck, not a start field', () => {
    expect(gameData.getCategoriesForTerrainTile('G910')).toContain('wrack');
    expect(gameData.getCategoriesForTerrainTile('G910')).not.toContain('standard');
  });
});
