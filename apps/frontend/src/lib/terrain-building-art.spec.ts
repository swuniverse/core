import {
  buildingArtContextForField,
  resolveTerrainBuildingArt,
  type TerrainBuildingArtSource,
} from './terrain-building-art';
import type { BuildingArtContext } from './building-art-environment';

const source: TerrainBuildingArtSource = {
  enabled: true,
  registry: {
    SEA1O: {
      default: 'generated/terrain/SEA1O-default',
      water: 'generated/terrain/SEA1O-water',
      deepwater: 'generated/terrain/SEA1O-deepwater',
    },
    '11010100': {
      default: 'generated/terrain/11010100-default',
    },
  },
  defaultWaterBuildingKeys: new Set(['SEA1O']),
};

function context(
  updates: Partial<BuildingArtContext> = {},
): BuildingArtContext {
  return {
    terrainTileId: null,
    fieldType: null,
    layer: null,
    ...updates,
  };
}

describe('resolveTerrainBuildingArt', () => {
  it('normalizes a missing ColonyField layer to null', () => {
    expect(
      buildingArtContextForField({ terrainTileId: 'U401', fieldType: 201 }),
    ).toEqual({ terrainTileId: 'U401', fieldType: 201, layer: null });
  });

  it('uses the explicit field environment when a field context is supplied', () => {
    expect(
      resolveTerrainBuildingArt(
        'SEA1O',
        context({ terrainTileId: 'U401' }),
        source,
      ),
    ).toBe('generated/terrain/SEA1O-deepwater');
    expect(
      resolveTerrainBuildingArt('SEA1O', context({ layer: 'ORBIT' }), source),
    ).toBe('generated/terrain/SEA1O-default');
  });

  it('uses the water view for default-water keys when there is no context', () => {
    expect(resolveTerrainBuildingArt('SEA1O', undefined, source)).toBe(
      'generated/terrain/SEA1O-water',
    );
    expect(resolveTerrainBuildingArt('11010100', undefined, source)).toBe(
      'generated/terrain/11010100-default',
    );
  });

  it('falls back to the default override when the requested view is missing', () => {
    expect(
      resolveTerrainBuildingArt(
        '11010100',
        context({ terrainTileId: 'C410' }),
        source,
      ),
    ).toBe('generated/terrain/11010100-default');
  });

  it('leaves missing keys and disabled registries to the legacy resolver', () => {
    expect(resolveTerrainBuildingArt('unknown', undefined, source)).toBeNull();
    expect(
      resolveTerrainBuildingArt('SEA1O', undefined, {
        ...source,
        enabled: false,
      }),
    ).toBeNull();
  });
});
