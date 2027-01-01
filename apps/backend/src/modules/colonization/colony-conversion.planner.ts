export interface PlanBuilding {
  buildingId: number;
  layer: string | null;
  isHeadquarters: boolean;
}

export interface PlanTarget {
  fieldIndex: number;
  layer: string;
}

/**
 * Verteilt die Gebaeude einer Kolonie auf neue Felder. Zentrale zuerst, dann die
 * mit den wenigsten passenden Feldern. Gleiche Ebene, Bonus-Marker und wenig
 * umkaempfte Felder werden bevorzugt. Ergebnis: je Gebaeude ein fieldIndex oder null.
 */
export function planBuildingPlacement<T extends PlanTarget>(
  buildings: PlanBuilding[],
  targets: T[],
  fits: (buildingId: number, target: T) => boolean,
  benefits: (buildingId: number, target: T) => boolean = () => false,
): Array<number | null> {
  const candidates = buildings.map((building) =>
    targets.filter((target) => fits(building.buildingId, target)),
  );
  const demand = new Map<number, number>();
  for (const list of candidates)
    for (const target of list)
      demand.set(target.fieldIndex, (demand.get(target.fieldIndex) ?? 0) + 1);
  const order = buildings
    .map((_, index) => index)
    .sort(
      (a, b) =>
        Number(buildings[b].isHeadquarters) - Number(buildings[a].isHeadquarters) ||
        candidates[a].length - candidates[b].length ||
        a - b,
    );
  const taken = new Set<number>();
  const result: Array<number | null> = buildings.map(() => null);
  for (const index of order) {
    const { buildingId, layer } = buildings[index];
    const score = (target: T) => [
      target.layer === layer ? 0 : 1,
      benefits(buildingId, target) ? 0 : 1,
      demand.get(target.fieldIndex) ?? 0,
      target.fieldIndex,
    ];
    const [best] = candidates[index]
      .filter((target) => !taken.has(target.fieldIndex))
      .sort((a, b) => {
        const [left, right] = [score(a), score(b)];
        const at = left.findIndex((value, i) => value !== right[i]);
        return at < 0 ? 0 : left[at] - right[at];
      });
    if (!best) continue;
    taken.add(best.fieldIndex);
    result[index] = best.fieldIndex;
  }
  return result;
}

export interface SurfaceSpot {
  fieldIndex: number;
  /** New terrain when the field has to be levelled for the building. */
  terrainTileId: string | null;
}

/**
 * Finds surface fields for buildings that must not stand underground: first fields they fit on as they are, then
 * fields that terraforming could level for them. Plain fields are levelled before mines, water and bonus fields.
 */
export function planSurfacePlacement<
  T extends PlanTarget & { terrainTileId: string | null; bonusMarker?: string | null },
>(
  buildings: PlanBuilding[],
  freeFields: T[],
  fits: (buildingId: number, target: T) => boolean,
  terrain: { next(tile: string): string[]; categories(tile: string): string[] },
): Array<SurfaceSpot | null> {
  const surface = freeFields.filter((field) => field.layer === 'SURFACE');
  // A building without use for a bonus leaves those fields free where it can.
  const direct = planBuildingPlacement(buildings, surface, fits, (_id, field) => !field.bonusMarker);
  const taken = new Set(direct);
  const rest = surface.filter((field) => !taken.has(field.fieldIndex));
  const levels = new Map(rest.map((field) => [field.fieldIndex, reachableTerrain(field.terrainTileId, terrain.next)]));
  const levelled = (buildingId: number, field: T) =>
    levels.get(field.fieldIndex)!.find((terrainTileId) => fits(buildingId, { ...field, terrainTileId })) ?? null;
  const open = buildings.flatMap((building, index) => (direct[index] == null ? [{ ...building, buildingId: index }] : []));
  const second = planBuildingPlacement(
    open,
    rest,
    (index, field) => levelled(buildings[index].buildingId, field) != null,
    (_index, field) => !field.bonusMarker && terrain.categories(field.terrainTileId ?? '').length === 0,
  );
  const result: Array<SurfaceSpot | null> = direct.map((fieldIndex) =>
    fieldIndex == null ? null : { fieldIndex, terrainTileId: null });
  open.forEach(({ buildingId: index }, at) => {
    const field = rest.find(({ fieldIndex }) => fieldIndex === second[at]);
    if (field) result[index] = { fieldIndex: field.fieldIndex, terrainTileId: levelled(buildings[index].buildingId, field) };
  });
  return result;
}

/** Every terrain that terraforming can make of a tile, fewest steps first. */
function reachableTerrain(tile: string | null, next: (tile: string) => string[]): string[] {
  const found = tile == null ? [] : [tile];
  for (let at = 0; at < found.length; at += 1)
    for (const target of next(found[at])) if (!found.includes(target)) found.push(target);
  return found.slice(1);
}
