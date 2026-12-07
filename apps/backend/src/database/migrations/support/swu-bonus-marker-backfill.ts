import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import type { CelestialObjectType } from '../../../modules/starmap/entities/celestial-object.entity';
import {
  findArchetypeBySwuClassId,
  foundSwuColony,
} from '../../../modules/starmap/generator/swu-archetype-registry';
import {
  resolveSwuInstance,
  type SwuZoneSlot,
} from '../../../modules/starmap/generator/swu-planet-archetypes.generator';
import { isSwuBonusMarkerUsable } from '../../../modules/starmap/generator/swu-bonus-markers';

/** Tile -> Feldkategorien, wie GameDataService.getCategoriesForTerrainTile. */
export function loadMigrationFieldCategories(): (tile: string) => string[] {
  const path = join(
    process.cwd(),
    'game-data/data/buildings/swu-field-build-categories.yaml',
  );
  const data = yaml.load(readFileSync(path, 'utf-8')) as {
    fieldBuildCategories?: Array<{ id: string; tiles?: string[] }>;
  };
  const categories = new Map<string, string[]>();
  for (const category of data?.fieldBuildCategories ?? []) {
    for (const tile of category.tiles ?? []) {
      categories.set(tile, [...(categories.get(tile) ?? []), category.id]);
    }
  }
  return (tile) => categories.get(tile) ?? [];
}

export interface BackfillColony {
  userId: number;
  celestialObjectId: number;
  swuZoneSlot: number;
  object: {
    name: string | null;
    objectType: CelestialObjectType;
    swuRotation: string | null;
    swuRing: boolean | null;
    classId: number | null;
  };
}

export interface BackfillField {
  id: number;
  fieldIndex: number;
  layer: string;
  terrainTileId: string | null;
}

/**
 * Erzeugt die Bonus-Marker einer SWU-Kolonie nach, die vor der Marker-Spalte
 * gegruendet wurde: gleicher Seed wie createFollowUpSwuColony, also dieselben
 * Marker, die die Gruendung heute vergeben wuerde. Feldposition ueber die
 * Reihenfolge der fieldIndex je Layer (unabhaengig von der Orbit-Breite).
 * Ein Marker wird nur gesetzt, wenn das Feld noch das generierte Tile traegt
 * oder der Marker auf dem aktuellen Tile nutzbar ist - passt das Raster nicht
 * (Generator seither geaendert), bleibt die Kolonie unveraendert.
 */
export function computeBonusMarkerBackfill(
  colony: BackfillColony,
  fields: BackfillField[],
  classify: (tile: string) => string[],
): Array<{ fieldId: number; marker: string }> {
  const archetype =
    colony.object.classId != null
      ? findArchetypeBySwuClassId(colony.object.classId)
      : null;
  if (!archetype) return [];
  const instance = resolveSwuInstance({
    name: colony.object.name,
    objectType: colony.object.objectType,
    swuRotation: colony.object.swuRotation as never,
    swuRing: colony.object.swuRing,
  });

  let founded: ReturnType<typeof foundSwuColony>;
  try {
    founded = foundSwuColony(
      archetype,
      instance.rotation,
      instance.bodyFeature,
      colony.swuZoneSlot as SwuZoneSlot,
      `colony-${colony.userId}-${colony.celestialObjectId}`,
      classify,
    );
  } catch {
    return [];
  }

  const grids: Record<string, string[][]> = {
    SURFACE: founded.surface,
    UNDERGROUND: founded.untergrund,
  };
  const updates: Array<{ fieldId: number; marker: string }> = [];
  for (const marker of founded.bonusMarkers) {
    const grid = grids[marker.layer];
    const width = grid?.[0]?.length ?? 0;
    const layerFields = fields
      .filter((field) => field.layer === marker.layer)
      .sort((a, b) => a.fieldIndex - b.fieldIndex);
    if (!width || layerFields.length !== grid.length * width) continue;
    const field = layerFields[marker.y * width + marker.x];
    const tile = field?.terrainTileId ?? null;
    if (!field || !tile) continue;
    if (
      tile !== grid[marker.y][marker.x] &&
      !isSwuBonusMarkerUsable(marker.type, tile, classify(tile))
    ) {
      continue;
    }
    updates.push({ fieldId: field.id, marker: marker.type });
  }
  return updates;
}
