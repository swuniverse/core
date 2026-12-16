import {
  applyProductionBoost,
  isProductionBoostedBuilding,
  type ProductionBoostState,
} from '@swuniverse/shared';
import type {
  BuildingDef,
  ColonyField,
  ColonyStorageItem,
  FieldCategoriesSummary,
  TerrainBaseTypes,
  TerraformingDef,
} from './types';
import type { SwuDayTime } from '../../lib/daylight';

export function canAfford(
  building: BuildingDef,
  storage: ColonyStorageItem[],
  energy: number,
): boolean {
  return (
    energy >= (building.epsCost || 0) &&
    (building.resourceCosts || []).every(
      (cost) =>
        (storage.find((item) => item.commodityId === cost.commodityId)
          ?.amount || 0) >= cost.amount,
    )
  );
}

export function maxAffordable(
  building: BuildingDef,
  storage: ColonyStorageItem[],
  energy: number,
): number {
  const costs = building.resourceCosts || [];
  const limits = costs.map((cost) => {
    const avail =
      storage.find((item) => item.commodityId === cost.commodityId)?.amount ||
      0;
    return cost.amount > 0 ? Math.floor(avail / cost.amount) : Infinity;
  });
  const energyCost = building.epsCost || 0;
  if (energyCost > 0) {
    limits.push(Math.floor(energy / energyCost));
  }
  return limits.length > 0 ? Math.min(...limits) : Infinity;
}

export function formatBuildTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m`;
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** STU `ColonyRotationTrait`: local time from `rotationFactor` (percent of a 24h day). */
export function colonyClock(rotationFactor: number, unixSeconds: number) {
  const rotationSeconds = Math.trunc((86400 * rotationFactor) / 100);
  const seconds = unixSeconds % rotationSeconds;
  const hours = (rotationSeconds / 3600) * (seconds / rotationSeconds);
  const hour = Math.floor(hours);
  const dayPercent = Math.trunc((seconds / rotationSeconds) * 100);
  const dayTime: SwuDayTime =
    dayPercent > 25 && dayPercent <= 37.5
      ? 'Morgen'
      : dayPercent > 37.5 && dayPercent <= 75
        ? 'Tag'
        : dayPercent > 75 && dayPercent <= 87.5
          ? 'Abend'
          : 'Nacht';
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    time: `${pad(hour)}:${pad(Math.floor(60 * (hours - hour)))}`,
    dayTime,
    rotationSeconds,
  };
}

/** STU `TemplateHelper::formatSeconds`. */
export function formatSeconds(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h > 0 && `${h}h`, m > 0 && `${m}m`, s > 0 && `${s}s`]
    .filter(Boolean)
    .join(' ');
}

export function formatSignedAmount(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/** Faktor des Start-Produktionsboosts, z. B. "×2,4". */
export function formatBoostFactor(factor: number): string {
  return `×${factor.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

/** Kalendertag YYYY-MM-DD als TT.MM.JJJJ. */
export function formatBoostDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

/**
 * Zusatz einer Produktionszeile durch den Start-Produktionsboost (0 ohne Boost).
 * Energie und Vorkommen werden nie geboostet.
 */
export function productionBoostBonus(
  amount: number,
  production: ReadonlyArray<{ commodityId: number; amount: number }>,
  boost: ProductionBoostState | null | undefined,
  isDeposit = false,
): number {
  if (!boost?.active || isDeposit || !isProductionBoostedBuilding(production)) return 0;
  return applyProductionBoost(amount, boost.factor) - amount;
}

function baseTerrainType(tileId: string, terrainBaseTypes?: TerrainBaseTypes): string {
  const baseType = terrainBaseTypes?.[tileId];
  if (typeof baseType === 'number') return String(baseType);
  // Snapshots from before the catalog migration can still contain encoded STU IDs.
  return /^[1-9]\d{4,5}$/.test(tileId) ? String(Math.floor(Number(tileId) / 100)) : tileId;
}

export function isBonusTerrainTile(
  field: ColonyField,
  terrainBaseTypes?: TerrainBaseTypes,
): boolean {
  const tileId = String(field.terrainTileId ?? field.fieldType);
  return baseTerrainType(tileId, terrainBaseTypes) !== tileId;
}

export function getFieldTypeCandidates(
  field: ColonyField,
  terrainBaseTypes?: TerrainBaseTypes,
): number[] {
  // terrainTileId ist string|null (SWU-Codes wie "A540") - nur reine Zahlen (alte STU-Felder) einbeziehen.
  const terrainTileId =
    field.terrainTileId != null && /^\d+$/.test(field.terrainTileId)
      ? Number(field.terrainTileId)
      : undefined;
  const normalizedFieldType = Number(
    baseTerrainType(String(field.fieldType), terrainBaseTypes),
  );
  return [terrainTileId, field.fieldType, normalizedFieldType].filter(
    (fieldType, index, values): fieldType is number =>
      fieldType !== null &&
      fieldType !== undefined &&
      values.indexOf(fieldType) === index,
  );
}

/** Numerische Feldtyp-Kandidaten plus roher terrainTileId-String (auch nicht-numerisch, z.B. "E432"), fuer Terraforming-Matching. */
export function getFieldIdentityCandidates(
  field: ColonyField,
  terrainBaseTypes?: TerrainBaseTypes,
): string[] {
  const candidates = getFieldTypeCandidates(field, terrainBaseTypes).map((candidate) =>
    String(candidate),
  );
  if (field.terrainTileId != null && !candidates.includes(field.terrainTileId)) {
    candidates.push(field.terrainTileId);
  }
  return candidates;
}

/**
 * Baubarkeits-Check analog zum Backend (isBuildingAllowedOnField): erst die
 * alten numerischen allowedFieldTypes, dann zusaetzlich die SWU-Feldkategorien
 * (terrainTileId -> Kategorien wie "standard"/"bergbau"/"orbit"). "any"-
 * Kategorien erlauben jedes Gebaeude.
 */
export function buildingAllowedOnField(
  building: BuildingDef,
  field: ColonyField,
  fieldCategories: FieldCategoriesSummary,
): boolean {
  if (
    getFieldTypeCandidates(field, fieldCategories.terrainBaseTypes).some((fieldType) =>
      building.allowedFieldTypes.includes(fieldType),
    )
  ) {
    return true;
  }
  if (!field.terrainTileId) return false;
  const tileCategories = fieldCategories.tiles[field.terrainTileId] ?? [];
  // Kuppel gibt dem Feld Atmosphaere: wie ein "standard"-Feld.
  const categories =
    field.hasDome && !tileCategories.includes('standard')
      ? [...tileCategories, 'standard']
      : tileCategories;
  return categories.some(
    (category) =>
      fieldCategories.anyCategories.includes(category) ||
      building.allowedFieldTypes.includes(category),
  );
}

export function getEffectiveBuildingForField(
  building: BuildingDef,
  field: ColonyField,
  buildingMap: Record<number, BuildingDef | undefined>,
  terrainBaseTypes?: TerrainBaseTypes,
): BuildingDef {
  for (const fieldType of getFieldTypeCandidates(field, terrainBaseTypes)) {
    const alternative = building.fieldAlternatives?.find(
      (entry) => entry.fieldtype === fieldType,
    );
    if (alternative) {
      return buildingMap[alternative.alternateBuildingId] ?? building;
    }
  }
  return building;
}

export function getTerraformingOptionsForField(
  field: ColonyField,
  terraformingDefs: TerraformingDef[],
  terrainBaseTypes?: TerrainBaseTypes,
): TerraformingDef[] {
  const normalizeTarget = (value: string) => baseTerrainType(value, terrainBaseTypes);
  return getFieldIdentityCandidates(field, terrainBaseTypes)
    .flatMap((fieldType) =>
      terraformingDefs.filter((option) => option.fromFieldType === fieldType),
    )
    .filter((option, index, options) => {
      const targetType = normalizeTarget(option.toFieldType);
      return (
        options.findIndex(
          (candidate) => normalizeTarget(candidate.toFieldType) === targetType,
        ) === index
      );
    });
}
