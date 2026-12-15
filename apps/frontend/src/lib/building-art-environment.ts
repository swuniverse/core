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
/** Explicit numeric terrain artwork metadata under current SWU identities. */
const NUMERIC_TERRAIN_ENVIRONMENTS: Record<number, BuildingArtEnvironment> = {
  "801000012": "water",
  "801000017": "water",
  "801000019": "water",
  "801000023": "water",
  "801000025": "water",
  "801000029": "water",
  "801000037": "water",
  "801000044": "water",
  "801000266": "orbit",
  "801000267": "orbit",
  "801000270": "orbit",
  "801000272": "orbit",
  "801000280": "orbit",
  "801000282": "orbit",
  "801000290": "orbit",
  "801000299": "orbit",
  "801000300": "orbit",
  "801000301": "orbit",
  "801000302": "orbit",
  "801000013": "water",
  "801000020": "water",
  "801000021": "water",
  "801000022": "water",
  "801000024": "water",
  "801000026": "water",
  "801000027": "water",
  "801000028": "water",
  "801000030": "water",
  "801000031": "water",
  "801000032": "water",
  "801000038": "water",
  "801000039": "water",
  "801000040": "water",
  "801000045": "water"
};
function classifyNumericFieldType(value: number): BuildingArtEnvironment {
  return NUMERIC_TERRAIN_ENVIRONMENTS[value] ?? 'default';
}

/** Classifies the field's artwork environment without inspecting display labels. */
export function classifyBuildingArtEnvironment(
  context: BuildingArtContext,
): BuildingArtEnvironment {
  if (context.layer === 'ORBIT') return 'orbit';

  const { terrainTileId } = context;
  if (typeof terrainTileId === 'string' && terrainTileId.length > 0) {
    if (/^\d+$/.test(terrainTileId)) {
      return classifyNumericFieldType(Number(terrainTileId));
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
    return classifyNumericFieldType(terrainTileId);
  }
  if (context.fieldType != null) {
    return classifyNumericFieldType(context.fieldType);
  }
  return 'default';
}
