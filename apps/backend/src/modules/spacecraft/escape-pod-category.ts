// Dependency-free so services that escape-pod.service itself imports can use it.

/** STU `SpacecraftRumpCategoryEnum::ESCAPE_PODS`: the ship class category of escape pods. */
export const ESCAPE_POD_CATEGORY = 'ESCAPE_POD';

/** STU `SpacecraftRump::isEscapePods`; needs the ship class relation. */
export const isEscapePod = (ship: { shipClass?: { category?: string } | null }): boolean =>
  ship.shipClass?.category === ESCAPE_POD_CATEGORY;
