import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

/** The real game-data files of the checkout for specs that check them. */
// Always the real files: GAME_DATA_PATH from .env is relative to the repo root, and other specs point it at fixtures.
export const dataDir = path.resolve(__dirname, '../../../../../../game-data/data');
export const load = <T>(file: string): T => yaml.load(fs.readFileSync(path.join(dataDir, file), 'utf8')) as T;

export interface ClassRow {
  key: string; name: string; category: string; role: string; buildMode?: string; sizeClass?: number; factionKey?: string | null; stuRumpId?: number;
  isNpc?: boolean; allowedBuildingFunctionIds?: number[]; buildCosts?: Array<{ commodityId: number; amount: number }>;
}
export interface ModuleItem {
  outputCommodityId: number; moduleType?: string; displayName?: string; moduleCategory?: string; fabricationCategory?: string;
  moduleLevel?: number; faction?: string | null; shipyardType?: string; costs?: Array<{ amount: number }>;
}

/** Slot type of a module, like GameDataService.classifyShipyardType. */
export function slotOf(item: ModuleItem): string | null {
  const name = `${item.displayName ?? ''} ${item.moduleType ?? ''}`;
  const category = item.fabricationCategory ?? item.moduleCategory;
  if (category === 'WEAPONS') return /Torpedorampe|orpedo-Werfer|Protonenraketen/.test(name) ? 'TORPEDO_BANK' : 'ENERGY_WEAPON';
  if (category === 'SHIELDS') return 'SHIELDS';
  if (category === 'DRIVE') {
    if (item.moduleCategory === 'HYPERDRIVE') return 'HYPERDRIVE';
    if (item.moduleCategory === 'SUBLIGHT_ENGINE') return 'SUBLIGHT_DRIVE';
    return name.includes('Hypermaterie-Reaktor') ? 'REACTOR' : null;
  }
  if (item.moduleCategory === 'HULL' || name.includes('Panzerung')) return 'HULL';
  if (item.moduleCategory === 'SENSORS' || name.includes('Sensor')) return 'SENSORS';
  if (item.moduleCategory === 'COMPUTER' || name.includes('Astromechdroide')) return 'COMPUTER';
  return name.includes('Energieverteiler') ? 'EPS' : null;
}

export const classes = load<{ shipClasses: ClassRow[] }>('ship-building/ship-classes.yaml').shipClasses;
export const moduleItems: ModuleItem[] = load<{ fabricationItems: ModuleItem[] }>('fabrication/stu-fabrication.yaml')
  .fabricationItems.filter((item) => item.moduleType)
  .map((item) => ({ ...item, shipyardType: item.shipyardType ?? slotOf(item) ?? undefined }));
export const rumpRules = new Map(
  load<{ rumpModuleRules: Array<{ stuRumpId: number; moduleRules: Record<string, { level: number; min: number; max: number }> }> }>('ship-building/stu-rump-module-rules.yaml').rumpModuleRules.map((rule) => [rule.stuRumpId, rule.moduleRules]),
);
export const slotRules = load<{ shipClassSlotRules: Array<{ category: string; allowedBuildingFunctionIds?: number[]; slots: Array<{ slotId: string; moduleCategory: string }> }> }>('ship-building/ship-class-slots.yaml').shipClassSlotRules;
