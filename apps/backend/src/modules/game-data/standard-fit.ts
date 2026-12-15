import { isHeavyWeapon, weaponAllowedForRole, ROLE_WEAPON_PROFILES } from './ship-class-rules';

export interface FitItem {
  outputCommodityId: number;
  moduleType?: string;
  shipyardType?: string | null;
  moduleLevel?: number | null;
  faction?: string | null;
}
export interface FitSlot {
  slotId: string;
  moduleCategory: string;
}
export interface StandardFitInput {
  slots: FitSlot[];
  items: FitItem[];
  /** Standard module level of a slot category on this hull (from the rump module rules). */
  levelOf: (slotCategory: string) => number | undefined;
  role: string;
  factionKey?: string | null;
  /** Ship hangars of the standard fit: the module and how many go into the first special slots. */
  hangars?: { commodityId: number; count: number };
  /** Extra check, usually the game data's own "may this hull take this module". */
  allowed?: (item: FitItem) => boolean;
}

/**
 * The standard configuration of a hull: for every slot except the optional special ones (cargo, life support) a
 * module of the standard level of its category (the first special slots take the ship hangars, if given). Neutral modules come before faction modules, the weapons follow the
 * weapon profile of the role (PULSE heavy blasters, TORPEDO the multi launcher, everything else light weapons) and
 * a module of the other faction is never taken. Slots without a fitting module stay empty.
 */
export function generateStandardFit(input: StandardFitInput): Array<{ slotId: string; commodityId: number }> {
  const hasProfile = input.role in ROLE_WEAPON_PROFILES;
  const selections: Array<{ slotId: string; commodityId: number }> = [];
  let hangarsLeft = input.hangars?.count ?? 0;
  for (const slot of input.slots) {
    if (slot.moduleCategory === 'SPECIAL') {
      if (hangarsLeft > 0 && input.hangars) {
        selections.push({ slotId: slot.slotId, commodityId: input.hangars.commodityId });
        hangarsLeft -= 1;
      }
      continue;
    }
    const level = input.levelOf(slot.moduleCategory);
    if (!level) continue;
    const candidates = input.items
      .filter(
        (item) =>
          item.shipyardType === slot.moduleCategory &&
          item.moduleLevel === level &&
          (!item.faction || item.faction === input.factionKey) &&
          (hasProfile ? weaponAllowedForRole(input.role, item.moduleType) : !isHeavyWeapon(item.moduleType)) &&
          (input.allowed?.(item) ?? true),
      )
      .sort((a, b) => Number(Boolean(a.faction)) - Number(Boolean(b.faction)) || a.outputCommodityId - b.outputCommodityId);
    if (candidates[0]) selections.push({ slotId: slot.slotId, commodityId: candidates[0].outputCommodityId });
  }
  return selections;
}

const COMBAT_CATEGORIES = ['CORVETTE', 'FRIGATE', 'DESTROYER', 'CRUISER'];

/** Classes whose standard plan is generated: the combat hulls of the designer and the NPC super cruiser (size 6, a cruiser: The Roost is size 6 as well). */
export const needsGeneratedStandardPlan = (def: { category: string; buildMode?: string | null; sizeClass?: number | null }): boolean =>
  (def.buildMode === 'MODULE' && COMBAT_CATEGORIES.includes(def.category)) || (def.sizeClass === 6 && def.category === 'CRUISER');
