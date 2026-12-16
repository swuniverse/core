/** Umwandlung einer alten STU-Kolonie in eine SWU-Kolonie. */
export interface ColonyConversionZoneDto {
  zoneSlot: 1 | 2 | 3;
  label: string;
  primaryBiome: string | null;
  secondaryBiome: string | null;
  temperatureRangeK: [number, number] | null;
  solarOutputTJ: number | null;
  colonizable: boolean;
  ores: Array<{ name: string; sources: number }>;
}

export interface ColonyConversionBuildingDto {
  name: string;
  count: number;
}

export interface ColonyConversionPreviewDto {
  zoneSlot: 1 | 2 | 3;
  /** false: die Koloniezentrale findet in dieser Zone kein Feld. */
  possible: boolean;
  fields: Array<{
    fieldIndex: number;
    layer: 'ORBIT' | 'SURFACE' | 'UNDERGROUND';
    terrainTileId: string;
    bonusMarker: string | null;
    buildingId: number | null;
    buildingName: string | null;
  }>;
  surfaceWidth: number;
  kept: ColonyConversionBuildingDto[];
  refunded: ColonyConversionBuildingDto[];
  refunds: Array<{ commodityId: number; name: string; amount: number }>;
  energy: { before: number; after: number };
  housing: { before: number; after: number };
}

export interface ColonyConversionDto {
  eligible: boolean;
  reason: string | null;
  archetype: string | null;
  zones: ColonyConversionZoneDto[];
  preview: ColonyConversionPreviewDto | null;
}
