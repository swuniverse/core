export type BuildingArtEnvironment =
  'default' | 'water' | 'deepwater' | 'orbit';

export type BuildingArtLayer = 'ORBIT' | 'SURFACE' | 'UNDERGROUND' | null;

export type BuildingArtContext = {
  terrainTileId: string | number | null;
  fieldType: number | null;
  layer: BuildingArtLayer;
};

const ORBIT_TILE_PREFIXES = ['OO', 'OU'];
const WATER_TILE_IDS = new Set([
  'A410',
  'A430',
  'A436',
  'A520',
  'A530',
  'C410',
  'C430',
  'C436',
  'E430',
  'E433',
  'E434',
  'E436',
]);
const WET_TILE_IDS = new Set(['B310', 'C310', 'C350', 'D310', 'E310', 'E313']);
const LEGACY_WATER_FIELD_TYPES = new Set([
  121, 126, 201, 210, 211, 212, 222, 232,
]);
// Canonical STU orbit phases from stu-surface-class-configs.ts. Numeric
// surface platforms (916, 946) and volcanic terrain remain land.
const LEGACY_ORBIT_FIELD_TYPES = new Set([
  900, 901, 903, 905, 913, 915, 931, 948, 961, 962, 963,
]);

function normalizeLegacyFieldType(value: number): number {
  return value >= 10000 ? Math.floor(value / 100) : value;
}

function classifyLegacyFieldType(value: number): BuildingArtEnvironment {
  const normalized = normalizeLegacyFieldType(value);
  if (LEGACY_ORBIT_FIELD_TYPES.has(normalized)) return 'orbit';
  if (LEGACY_WATER_FIELD_TYPES.has(normalized)) return 'water';
  return 'default';
}

/** Classifies the field's artwork environment without inspecting display labels. */
export function classifyBuildingArtEnvironment(
  context: BuildingArtContext,
): BuildingArtEnvironment {
  if (context.layer === 'ORBIT') return 'orbit';

  const { terrainTileId } = context;
  if (typeof terrainTileId === 'string' && terrainTileId.length > 0) {
    if (/^\d+$/.test(terrainTileId)) {
      return classifyLegacyFieldType(Number(terrainTileId));
    }
    if (
      ORBIT_TILE_PREFIXES.some((prefix) => terrainTileId.startsWith(prefix))
    ) {
      return 'orbit';
    }
    if (terrainTileId === 'U401') return 'deepwater';
    if (WATER_TILE_IDS.has(terrainTileId) || WET_TILE_IDS.has(terrainTileId)) {
      return 'water';
    }

    // A SWU tile code is authoritative even when its associated legacy type
    // happens to be water or orbit. Unlisted, snow, ice and altered-ground
    // tiles deliberately remain on the ordinary land artwork.
    return 'default';
  }

  if (typeof terrainTileId === 'number') {
    return classifyLegacyFieldType(terrainTileId);
  }
  if (context.fieldType != null) {
    return classifyLegacyFieldType(context.fieldType);
  }
  return 'default';
}
