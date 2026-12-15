const isDroidClass = (mode?: string | null) => mode === 'DROID';
const droidCrewMin = (size: number) =>
  size < 2
    ? 0
    : ((
        {
          0: 1,
          1: 1,
          2: 6,
          3: 12,
          4: 25,
          5: 60,
          6: 100,
        } as Record<number, number>
      )[size] ?? 1);

/** A design fighter: one pilot and one jump seat. */
export const FIGHTER_JUMP_SEATS = 1;
/** Passenger shuttles always carry this many passengers on top of their crew. */
export const SHUTTLE_PASSENGERS = 10;
/** Freighters always carry this many passengers on top of their crew. */
export const FREIGHTER_PASSENGERS = 5;
/** A cruiser hull always has room for this many crew, whatever its fit; carried ships need that space. */
export const CRUISER_CREW_MAX = 100;

type CrewDef = {
  key: string;
  category: string;
  role?: string;
  crewMin: number;
  crewMax: number;
  buildMode?: string | null;
  sizeClass?: number | null;
};

/**
 * Crew limits of a hull: design fighters 1 pilot + 1 jump seat; droid hulls the crew of any ship of their size
 * (none on fighters, shuttles and small freighters), no more than that; passenger shuttles carry 10 and
 * freighters 5 passengers on top of their crew (also droid shuttles and freighters); cruisers have room for 100.
 */
export function applyShipClassCrewRules<T extends CrewDef>(
  def: T,
  designFighter: boolean,
): T {
  let { crewMin, crewMax } = def;
  if (isDroidClass(def.buildMode)) {
    crewMin = droidCrewMin(def.sizeClass ?? 1);
    crewMax = crewMin;
  } else if (designFighter) {
    crewMin = 1;
    crewMax = crewMin + FIGHTER_JUMP_SEATS;
  }
  if (def.category === 'CRUISER') crewMax = Math.max(crewMax, CRUISER_CREW_MAX);
  if (def.key.includes('_SHUTTLE_'))
    crewMax = Math.max(crewMax, crewMin + SHUTTLE_PASSENGERS);
  else if (def.category === 'FREIGHTER')
    crewMax = Math.max(crewMax, crewMin + FREIGHTER_PASSENGERS);
  return crewMin === def.crewMin && crewMax === def.crewMax
    ? def
    : { ...def, crewMin, crewMax };
}

type ClassCrewDef = CrewDef & { role: string; crewFromClass?: boolean };

/**
 * Crew limits a class carries in play: the STU rump crew (unless the class keeps its own or is a design fighter),
 * then the rules above. Shared by the game-data loader and the import, which stores the result in ship_class_defs.
 */
export function resolveShipClassCrew<T extends ClassCrewDef>(
  definition: T,
  rumpCrew: (
    shipClassKey: string,
  ) => { baseCrew: number; maxCrew: number } | undefined,
): T {
  // Design fighters always carry exactly their class crew (1), never the STU rump range.
  const isDesignFighter =
    definition.category === 'FIGHTER' &&
    ['PULSE', 'STANDARD', 'TORPEDO'].includes(definition.role);
  const crew =
    definition.crewFromClass || isDesignFighter
      ? undefined
      : rumpCrew(definition.key);
  const sized = crew
    ? { ...definition, crewMin: crew.baseCrew, crewMax: crew.maxCrew }
    : definition;
  return applyShipClassCrewRules(sized, isDesignFighter);
}

type HangarShipDef = {
  buildCosts: CostLine[];
  defaultModuleCommodityIds: number[];
};

type CostLine = { commodityId: number; amount: number };
type ModuleLookup = (
  commodityId: number,
) => { outputAmount?: number; costs?: CostLine[] } | undefined;

/** Module commodities start here; everything below is a raw resource. */
const MODULE_COMMODITY_MIN = 10_000;

/** A module's value in raw resources (nested module costs are resolved recursively). */
function addModuleRawCosts(
  totals: Map<number, number>,
  commodityId: number,
  amount: number,
  lookup: ModuleLookup | undefined,
  depth = 0,
): void {
  const item =
    commodityId >= MODULE_COMMODITY_MIN ? lookup?.(commodityId) : undefined;
  if (!item?.costs?.length || depth > 5) {
    totals.set(commodityId, (totals.get(commodityId) ?? 0) + amount);
    return;
  }
  const output =
    item.outputAmount && item.outputAmount > 0 ? item.outputAmount : 1;
  for (const cost of item.costs)
    addModuleRawCosts(
      totals,
      cost.commodityId,
      (cost.amount * amount) / output,
      lookup,
      depth + 1,
    );
}

/**
 * Raw-resource cost of building `amount` hangar hulls at an airfield. No modules are consumed:
 * a hull without explicit costs costs the converted raw value of its standard modules.
 */
export function hangarBuildCosts(
  hangarDef: Pick<HangarShipDef, 'buildCosts' | 'defaultModuleCommodityIds'>,
  amount: number,
  lookup?: ModuleLookup,
): CostLine[] {
  const totals = new Map<number, number>();
  for (const cost of hangarDef.buildCosts ?? [])
    totals.set(
      cost.commodityId,
      (totals.get(cost.commodityId) ?? 0) + cost.amount * amount,
    );
  if (totals.size === 0)
    for (const commodityId of hangarDef.defaultModuleCommodityIds ?? [])
      addModuleRawCosts(totals, commodityId, amount, lookup);
  return Array.from(totals, ([commodityId, required]) => ({
    commodityId,
    amount: Math.ceil(required),
  }));
}

export function effectiveSlots<
  T extends { slots: Slot[]; moduleSlots: Record<string, number> },
>(rule: T, specialSlots: number | undefined) {
  if (specialSlots === undefined) return rule;
  const templates = rule.slots.filter(
    (slot) => slot.moduleCategory === 'SPECIAL',
  );
  const special = Array.from({ length: specialSlots }, (_, index) => {
    const template = templates[Math.min(index, templates.length - 1)];
    if (!template) return undefined;
    if (index < templates.length) return template;
    // The category template only draws two special slots: further ones reuse the last position.
    return {
      ...template,
      slotId: `${template.slotId.replace(/-\d+$/, '')}-extra-${index + 1}`,
      label: `Spezial ${index + 1}`,
    };
  }).filter((slot): slot is NonNullable<typeof slot> => slot !== undefined);
  const slots = [
    ...rule.slots.filter((slot) => slot.moduleCategory !== 'SPECIAL'),
    ...special,
  ].map((slot, index) => ({ ...slot, order: index }));

  return {
    ...rule,
    moduleSlots: {
      ...rule.moduleSlots,
      SPECIAL: specialSlots,
    },
    slots,
  };
}

type Slot = {
  slotId: string;
  moduleCategory: string;
  label: string;
  order: number;
};
export const legacySpecialSlots = (size: number, role: string) =>
  size + (role === 'SCOUT' || role === 'MULTI' ? 1 : 0);
