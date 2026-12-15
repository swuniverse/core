import { shipBuildingSync } from './ship-building-sync';
import { fabricationSync } from './fabrication-sync';
import { CATALOG_SYNCS } from './catalog-sync';
import type { GameDataDomainSync } from './game-data-sync';

/** Registered catalogs, including their ordered relationships. */
export const GAME_DATA_SYNCS: GameDataDomainSync[] = [
  ...CATALOG_SYNCS, shipBuildingSync, fabricationSync,
];
