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
