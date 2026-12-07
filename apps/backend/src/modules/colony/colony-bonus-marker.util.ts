import type { ColonyField } from './entities/colony-field.entity';
import { isSwuBonusMarkerUsable } from '../starmap/generator/swu-bonus-markers';
import {
  bonusMarkerEnergyFactor,
  bonusMarkerHousingFactor,
  bonusMarkerProductionFactor,
} from '@swuniverse/shared';

/** Nur das, was die Faktoren aus dem GameDataService brauchen. */
export interface MarkerCategoryLookup {
  getCategoriesForTerrainTile(terrainTileId: string): string[];
}

/*
 * Planetare Bonus-Marker (siehe starmap/generator/swu-bonus-markers.ts); die
 * Faktoren selbst liegen in @swuniverse/shared (bonus-marker-yield.ts), damit
 * die Anzeige im Frontend dieselbe Rechnung nutzt. KYBER wirkt nicht pro
 * Gebaeude, sondern als zusaetzliche Quelle (+1) in der Basisproduktion der
 * Kolonie, siehe ColonyStatsService.getSwuBaseProduction.
 */

type MarkerField =
  | Pick<ColonyField, 'bonusMarker' | 'terrainTileId'>
  | null
  | undefined;

/**
 * Der Bonus gilt nur, solange der Marker zum AKTUELLEN Tile passt (nach
 * Geoengineering kann er ausgegraut sein). Auf Feldern mit Gebaeude ist
 * Geoengineering nicht moeglich, das Tile aendert sich dort also nie
 * waehrend das Gebaeude steht. Ohne Lookup (z.B. Tests) zaehlt der Marker.
 */
function activeMarker(
  field: MarkerField,
  lookup?: MarkerCategoryLookup,
): string | null {
  const marker = field?.bonusMarker ?? null;
  if (!marker || !lookup) return marker;
  const tile = field?.terrainTileId ?? null;
  return tile &&
    isSwuBonusMarkerUsable(marker, tile, lookup.getCategoriesForTerrainTile(tile))
    ? marker
    : null;
}

export function energyYieldFactor(
  field: MarkerField,
  lookup?: MarkerCategoryLookup,
): number {
  return bonusMarkerEnergyFactor(activeMarker(field, lookup));
}

export function housingYieldFactor(
  field: MarkerField,
  lookup?: MarkerCategoryLookup,
): number {
  return bonusMarkerHousingFactor(activeMarker(field, lookup));
}

export function productionYieldFactor(
  field: MarkerField,
  commodityId: number,
  lookup?: MarkerCategoryLookup,
): number {
  return bonusMarkerProductionFactor(activeMarker(field, lookup), commodityId);
}
