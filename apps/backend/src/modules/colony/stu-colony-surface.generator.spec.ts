import { loadRealGameData, catalogIds } from '../game-data/testing/real-game-data';
const catalog = loadRealGameData().getSurfaceCatalog();
const tileId = (id:number) => catalogIds.surface.map[id];
import {
  StuColonySurfaceGenerator,
  normalizeStuTerrainType,
} from './stu-colony-surface.generator';

describe('StuColonySurfaceGenerator', () => {
  it.each([201, 203, 205].map(id => catalogIds.colonyClass.map[id]))(
    'generates deterministic 10x10 STU-like colony fields for class %i',
    (classId) => {
      const generator = new StuColonySurfaceGenerator(catalog);

      const first = generator.generate(classId, 'same-seed', 2);
      const second = generator.generate(classId, 'same-seed', 2);

      expect(first).toEqual(second);
      expect(first.width).toBe(10);
      expect(first.surfaceHeight).toBe(6);
      expect(first.fields).toHaveLength(100);
      expect(first.fields.slice(0, 20).every((f) => f.fieldType === tileId(900))).toBe(
        true,
      );
      expect(first.fields.slice(20, 80).some((f) => f.fieldType !== tileId(900))).toBe(
        true,
      );
      expect(first.fields.slice(80).every((f) => Object.entries(catalogIds.surface.map).filter(([id]) => Number(id) >= 801).some(([,id]) => id === f.fieldType))).toBe(
        true,
      );
    },
  );

  it('uses explicit terrain metadata for base types and bonus tiles', () => {
    expect(normalizeStuTerrainType(tileId(112), catalog)).toBe(tileId(112));
    expect(normalizeStuTerrainType(tileId(121), catalog)).toBe(tileId(121));
    expect(normalizeStuTerrainType(tileId(211), catalog)).toBe(tileId(211));
    expect(normalizeStuTerrainType(tileId(851), catalog)).toBe(tileId(851));
    expect(normalizeStuTerrainType(tileId(40131), catalog)).toBe(tileId(401));
    expect(normalizeStuTerrainType(tileId(70121), catalog)).toBe(tileId(701));
    expect(normalizeStuTerrainType(tileId(11101), catalog)).toBe(tileId(111));
    expect(normalizeStuTerrainType(tileId(10103), catalog)).toBe(tileId(101));
  });
});
