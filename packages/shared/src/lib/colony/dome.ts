/**
 * Kuppeln: Overlay ueber Basisfeld und Gebaeude. Nur auf geraeumten Kratern
 * (Planeten ohne Atmosphaere) baubar; fertig behandelt das Feld wie ein
 * "standard"-Feld mit Atmosphaere.
 */
export const DOME_TERRAIN_TILES = [
  'G612',
  'G6A2',
  'G6B2',
  'G6C2',
  'G6D2',
] as const;

/** Durastahl-Legierung (21) und Kunststoff (4). */
export const DOME_COSTS: ReadonlyArray<{
  commodityId: number;
  amount: number;
}> = [
  { commodityId: 800000284, amount: 20 },
  { commodityId: 800000343, amount: 20 },
];

export const DOME_BUILD_SECONDS = 60 * 60;

export function isDomeTerrainTile(
  terrainTileId: string | null | undefined,
): boolean {
  return (
    terrainTileId != null &&
    (DOME_TERRAIN_TILES as readonly string[]).includes(terrainTileId)
  );
}

/** Eine Kuppel steht nur auf Kuppel-Terrain; wird das Feld umgeformt, faellt sie weg. */
export function clearDomeOffDomeTerrain(field: {
  terrainTileId: string | null;
  hasDome: boolean;
  domeFinishesAt: Date | null;
}): void {
  if (isDomeTerrainTile(field.terrainTileId)) return;
  field.hasDome = false;
  field.domeFinishesAt = null;
}
