const ASSET_BASE = import.meta.env.VITE_ASSET_BASE_URL || '/assets';

export function shipyardHullLayoutImage(imageKey: string): string {
  return `${ASSET_BASE}/shipyard/${imageKey}.svg`;
}

/** Classes whose drydock art is filed under a different name. */
const DRYDOCK_ALIASES: Record<string, string> = {
  REBEL_CORVETTE_HAMMERHEAD: 'rebel-escort-hammerhead',
};

export function shipyardDrydockImage(shipClassKey: string): string {
  const name =
    DRYDOCK_ALIASES[shipClassKey] ??
    shipClassKey.toLowerCase().replace(/_/g, '-');
  return `${ASSET_BASE}/shipyard/drydock/${name}.png`;
}
