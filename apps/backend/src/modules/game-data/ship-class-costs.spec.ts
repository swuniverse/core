import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { FACTION_SHOP_OWN_PRICE } from '../trade/trade-faction-shop';
import { moduleCount, REFERENCE_CREW_BY_SIZE, YARD_FUNCTION_BY_SIZE } from './ship-class-rules';

/**
 * Keeps costs, prices, module levels and yards of the real game-data files in the relation the model demands:
 * a ship costs as many fighters as it counts fleet points, its price follows, and its modules come from the
 * levels of its size.
 */
// Always the real files: GAME_DATA_PATH from .env is relative to the repo root, and other specs point it at fixtures.
const dataDir = path.resolve(__dirname, '../../../../../game-data/data');
const load = <T>(file: string): T => yaml.load(fs.readFileSync(path.join(dataDir, file), 'utf8')) as T;

interface ClassRow {
  key: string; category: string; role: string; buildMode?: string; sizeClass?: number; factionKey?: string | null; stuRumpId?: number;
  isNpc?: boolean; allowedBuildingFunctionIds?: number[]; buildCosts?: Array<{ commodityId: number; amount: number }>;
}
interface Item { outputCommodityId: number; moduleType?: string; displayName?: string; moduleCategory?: string; fabricationCategory?: string; moduleLevel?: number; faction?: string | null; costs?: Array<{ amount: number }> }

const classes = load<{ shipClasses: ClassRow[] }>('ship-building/ship-classes.yaml').shipClasses;
const items = load<{ fabricationItems: Item[] }>('fabrication/stu-fabrication.yaml').fabricationItems.filter((item) => item.moduleType);
const rules = new Map(
  load<{ rumpModuleRules: Array<{ stuRumpId: number; moduleRules: Record<string, { level: number; min: number; max: number }> }> }>('ship-building/stu-rump-module-rules.yaml').rumpModuleRules.map((rule) => [rule.stuRumpId, rule.moduleRules]),
);
const slotRules = load<{ shipClassSlotRules: Array<{ category: string; allowedBuildingFunctionIds?: number[] }> }>('ship-building/ship-class-slots.yaml').shipClassSlotRules;

const SLOTS = ['HULL', 'SHIELDS', 'EPS', 'SUBLIGHT_DRIVE', 'REACTOR', 'COMPUTER', 'SENSORS', 'HYPERDRIVE', 'ENERGY_WEAPON', 'TORPEDO_BANK'];
/** Slot type of a module, like GameDataService.classifyShipyardType. */
function slotOf(item: Item): string | null {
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
const units = (costs?: Array<{ amount: number }>) => (costs ?? []).reduce((sum, cost) => sum + cost.amount, 0);

/**
 * Material of a standard fit: one light module per slot of the given level (light weapons: STANDARD role), base
 * modules as often as the size of the hull takes them (moduleCount).
 */
function standardFitUnits(level: number, size = level): number {
  return SLOTS.reduce((sum, slot) => {
    const pool = items.filter((item) => slotOf(item) === slot && item.moduleLevel === level);
    const wanted = slot === 'ENERGY_WEAPON' ? pool.filter((item) => !/^Schwer/.test(item.moduleType ?? '')) : slot === 'TORPEDO_BANK' ? pool.filter((item) => item.moduleType === 'Protonentorpedo-Werfer') : pool;
    const module = wanted.find((item) => !item.faction) ?? wanted[0];
    if (!module) throw new Error(`Kein Modul ${slot} der Stufe ${level}`);
    return sum + units(module.costs) * moduleCount(size, slot);
  }, 0);
}

const COMBAT_CATEGORIES = ['CORVETTE', 'FRIGATE', 'DESTROYER', 'CRUISER'];
const isCombat = (def: ClassRow) =>
  COMBAT_CATEGORIES.includes(def.category) || (def.category === 'FIGHTER' && !['SHUTTLE', 'COLONIZER', 'WORKBEE'].includes(def.role));
/** The gunboats LAAT/I, ST-70 and the Hutten pirates' K-52 (a copy of the ST-70) are size 1 but fly with level 2 modules. */
const LEVEL_EXCEPTIONS = new Set(['SALVAGE_CORVETTE_LAAT_I', 'SALVAGE_CORVETTE_ST_70', 'NEUTRAL_CORVETTE_K52', 'SALVAGE_FIGHTER_LAAT_I', 'SALVAGE_FIGHTER_ST_70']);
const playerModuleHulls = classes.filter(
  (def) => ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'].includes(def.factionKey ?? '') && def.buildMode === 'MODULE' && COMBAT_CATEGORIES.includes(def.category) && (def.sizeClass ?? 0) >= 2 && (def.sizeClass ?? 0) <= 5,
);

describe('ship class costs, prices and module levels', () => {
  it('takes the module levels of combat hulls from their size: standard level, selectable one below to one above', () => {
    const problems: string[] = [];
    for (const def of classes.filter((candidate) => isCombat(candidate) && candidate.buildMode && !LEVEL_EXCEPTIONS.has(candidate.key))) {
      const size = def.sizeClass ?? 0;
      const level = size <= 1 ? 1 : size;
      const min = size <= 1 ? 1 : size >= 6 ? 6 : size - 1; // the NPC super cruiser only has level 6 modules
      const max = size <= 1 ? 1 : Math.min(6, size + 1);
      const rule = rules.get(def.stuRumpId ?? -1);
      if (!rule) { problems.push(`${def.key}: Rumpf ${def.stuRumpId} ohne Modulregeln`); continue; }
      for (const [slot, value] of Object.entries(rule)) {
        if (value.level === 0) continue; // slots a hull does not have
        if (value.level !== level || value.min !== min || value.max !== max) problems.push(`${def.key} ${slot}: Stufe ${value.level} [${value.min}-${value.max}], erwartet ${level} [${min}-${max}]`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('builds in the yard of its size', () => {
    const categoryFunctions = Object.fromEntries(slotRules.map((rule) => [rule.category, rule.allowedBuildingFunctionIds ?? []]));
    const problems = classes
      .filter((def) => def.category !== 'STATION' && ['HULL', 'MODULE'].includes(def.buildMode ?? ''))
      .filter((def) => !(def.allowedBuildingFunctionIds ?? categoryFunctions[def.category] ?? []).includes(YARD_FUNCTION_BY_SIZE[def.sizeClass ?? 0] as number))
      .map((def) => `${def.key}: Größe ${def.sizeClass} braucht Funktion ${YARD_FUNCTION_BY_SIZE[def.sizeClass ?? 0]}`);
    expect(problems).toEqual([]);
  });

  it('costs as many fighters as it counts fleet points: modules of its size plus base hull costs', () => {
    const fighter = standardFitUnits(1, 1);
    const problems = playerModuleHulls
      .map((def) => {
        const size = def.sizeClass as number;
        const total = standardFitUnits(size, size) + units(def.buildCosts);
        const ratio = total / fighter;
        const target = REFERENCE_CREW_BY_SIZE[size];
        return Math.abs(ratio / target - 1) > 0.05 ? `${def.key}: kostet ${ratio.toFixed(1)} Jäger, Ziel ${target}` : null;
      })
      .filter(Boolean);
    expect(problems).toEqual([]);
  });

  it('prices frigates, destroyers and cruisers in the ratio of their build effort to the corvette', () => {
    const effort = (size: number) => {
      const def = playerModuleHulls.find((candidate) => candidate.sizeClass === size) as ClassRow;
      return standardFitUnits(size, size) + units(def.buildCosts);
    };
    const bySize: Array<[number, string]> = [[3, 'FRIGATE'], [4, 'DESTROYER'], [5, 'CRUISER']];
    for (const [size, category] of bySize) {
      const priceRatio = FACTION_SHOP_OWN_PRICE[category] / FACTION_SHOP_OWN_PRICE.CORVETTE;
      const effortRatio = effort(size) / effort(2);
      expect(Math.abs(priceRatio / effortRatio - 1)).toBeLessThan(0.05);
    }
  });
});
