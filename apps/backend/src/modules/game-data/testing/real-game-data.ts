import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GameDataService } from '../game-data.service';
import { readGameDataSnapshot } from '../game-data-snapshot';
import type { ShipyardType } from '../shipyard-types';

const snapshotPath = resolve(__dirname, '../../../../../../game-data/snapshots/catalog-v1.json');
export const catalogSnapshot = readGameDataSnapshot(snapshotPath);
export const catalogDomains = catalogSnapshot.domains;
export const loadRealGameData = (): GameDataService =>
  GameDataService.fromFixture(structuredClone(catalogDomains));

export interface ClassRow {
  key: string;
  name: string;
  category: string;
  role: string;
  buildMode?: string;
  sizeClass?: number;
  factionKey?: string | null;
  unlockTechId?: number | null;
  starterAllowed?: boolean;
  isNpc?: boolean;
  allowedBuildingFunctionIds?: number[];
  buildCosts?: Array<{ commodityId: number; amount: number }>;
}
export interface ModuleItem {
  outputCommodityId: number;
  moduleType?: string;
  displayName?: string;
  moduleCategory?: string;
  fabricationCategory?: string;
  moduleLevel?: number;
  faction?: string | null;
  shipyardType?: ShipyardType | null;
  costs?: Array<{ amount: number }>;
}

/** Explicit slot type stored in the SWU catalog. */
export function slotOf(item: ModuleItem): string | null {
  return item.shipyardType ?? null;
}

export const classes = catalogDomains.ship_building.shipClasses as ClassRow[];
export const fabricationItems = catalogDomains.fabrication.fabricationItems as ModuleItem[];
export const moduleItems = fabricationItems.filter((item) => item.moduleType);
export const rumpRules = new Map(
  catalogDomains.ship_building.rumpModuleRules.map((rule) => [
    rule.shipClassKey,
    rule.moduleRules,
  ]),
);
export const slotRules = catalogDomains.ship_building.shipClassSlotRules;

export const catalogIds = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../database/migrations/support/swu-catalog-ids.json'),
    'utf8',
  ),
) as Record<string, { map: Record<string, number> }>;
