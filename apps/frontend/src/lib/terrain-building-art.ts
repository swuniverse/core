import {
  DEFAULT_WATER_BUILDING_KEYS,
  TERRAIN_BUILDING_ART,
  TERRAIN_BUILDING_ART_ENABLED,
} from './terrain-building-art.generated';
import type { ColonyField } from '../pages/colonies/types';
import {
  classifyBuildingArtEnvironment,
  type BuildingArtContext,
  type BuildingArtEnvironment,
} from './building-art-environment';

export type TerrainBuildingArtVariants = Readonly<
  Partial<Record<'default' | 'water' | 'deepwater', string>>
>;

export type TerrainBuildingArtRegistry = Readonly<
  Record<string, TerrainBuildingArtVariants | undefined>
>;

export type TerrainBuildingArtSource = {
  enabled: boolean;
  registry: TerrainBuildingArtRegistry;
  defaultWaterBuildingKeys: ReadonlySet<string>;
};

export const TERRAIN_BUILDING_ART_SOURCE: TerrainBuildingArtSource = {
  enabled: TERRAIN_BUILDING_ART_ENABLED,
  registry: TERRAIN_BUILDING_ART,
  defaultWaterBuildingKeys: DEFAULT_WATER_BUILDING_KEYS,
};

function supportedRegistryEnvironment(
  environment: BuildingArtEnvironment,
): 'default' | 'water' | 'deepwater' {
  return environment === 'orbit' ? 'default' : environment;
}

/** Returns a registry prefix, or null to keep the established building resolver. */
export function resolveTerrainBuildingArt(
  buildingKey: string,
  context: BuildingArtContext | undefined,
  source: TerrainBuildingArtSource = TERRAIN_BUILDING_ART_SOURCE,
): string | null {
  if (!source.enabled) return null;

  const variants = source.registry[buildingKey];
  if (!variants) return null;

  const environment = context
    ? classifyBuildingArtEnvironment(context)
    : source.defaultWaterBuildingKeys.has(buildingKey)
      ? 'water'
      : 'default';
  const variantKey = supportedRegistryEnvironment(environment);
  return variants[variantKey] ?? variants.default ?? null;
}

/** Projects a ColonyField into the explicit, stable image resolver contract. */
export function buildingArtContextForField(
  field: Pick<ColonyField, 'terrainTileId' | 'fieldType' | 'layer'>,
): BuildingArtContext {
  return {
    terrainTileId: field.terrainTileId,
    fieldType: field.fieldType,
    layer: field.layer ?? null,
  };
}
