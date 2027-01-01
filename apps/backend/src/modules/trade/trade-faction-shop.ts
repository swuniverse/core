/** Ships the faction trade posts sell for prestige, in the standard configuration (admin buildplan "Standard <name>"). */
export type FactionShopFaction = 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE';

export const FACTION_SHOP_CATEGORY_LABEL: Record<string, string> = {
  CIVIL: 'Zivil',
  FIGHTER: 'Jäger',
  FREIGHTER: 'Frachter',
  CORVETTE: 'Korvette',
  FRIGATE: 'Fregatte',
  DESTROYER: 'Zerstörer',
  CRUISER: 'Kreuzer',
};

/**
 * Prestige price of a ship class; posts only sell to their own faction. Fighters, civil ships, freighters and
 * corvettes are fixed (fighters, civil ships and freighters were lowered by a fifth); from the corvette up the price follows the build effort (modules plus base hull costs),
 * which follows the fleet points of the size: frigate 2x, destroyer 25/6x, cruiser 10x the corvette price.
 * ship-class-costs.spec.ts keeps these ratios in line with the game-data costs.
 */
export const FACTION_SHOP_OWN_PRICE: Record<string, number> = {
  CIVIL: 220,
  FIGHTER: 220,
  FREIGHTER: 320,
  CORVETTE: 800,
  FRIGATE: 1600,
  DESTROYER: 3350,
  CRUISER: 8000,
};

/**
 * Categories the shops list but do not sell (yet; currently none, everything is on sale): the offers show up like any other, with a greyed buy button, and the
 * server refuses the purchase. Taking a category out of this set opens it for sale; the prices are already set.
 */
export const SHOP_LOCKED_CATEGORIES: ReadonlySet<string> = new Set<string>();
export const isShopEntryAvailable = (entry: { category: string }): boolean => !SHOP_LOCKED_CATEGORIES.has(entry.category);

/** The cartographer variant: standard fit plus an Astrometrie-Labor, for a surcharge. */
export const CARTOGRAPHER_VARIANT = 'KARTOGRAF';
export const CARTOGRAPHER_SURCHARGE = 50;

export type FactionShopEntry = {
  key: string;
  category: string;
  variant?: typeof CARTOGRAPHER_VARIANT;
  /**
   * Price of a mass-produced fighter, half to 86 % of the fighter price like its build costs. It has no hyperdrive, so
   * the post puts the hull into the player's account instead of a ship into space: a freighter takes it to a colony.
   */
  hullPrice?: number;
};

/** Offer id used in the buy route: the class key, with `:KARTOGRAF` for the cartographer variant. */
export const factionShopOfferId = (entry: FactionShopEntry): string => (entry.variant ? `${entry.key}:${entry.variant}` : entry.key);

export const FACTION_SHOP_CATALOG: Record<FactionShopFaction, FactionShopEntry[]> = {
  REBEL_ALLIANCE: [
    { key: 'REBEL_SHUTTLE_U_WING', category: 'CIVIL' },
    { key: 'REBEL_FREIGHTER_HAWK', category: 'FREIGHTER' },
    { key: 'REBEL_FREIGHTER_GR75', category: 'FREIGHTER' },
    { key: 'REBEL_FREIGHTER_BFF1', category: 'FREIGHTER' },
    { key: 'REBEL_FIGHTER_X_WING', category: 'FIGHTER' },
    { key: 'REBEL_FIGHTER_Y_WING', category: 'FIGHTER' },
    { key: 'REBEL_FIGHTER_B_WING', category: 'FIGHTER' },
    { key: 'REBEL_CORVETTE_HAMMERHEAD', category: 'CORVETTE' },
    { key: 'REBEL_CORVETTE_DEFENDER', category: 'CORVETTE' },
    { key: 'REBEL_CORVETTE_BRAHATOK', category: 'CORVETTE' },
    { key: 'REBEL_CORVETTE_BRAHATOK', category: 'CORVETTE', variant: CARTOGRAPHER_VARIANT },
    { key: 'REBEL_FRIGATE_CR90', category: 'FRIGATE' },
    { key: 'REBEL_FRIGATE_NEBULON_B', category: 'FRIGATE' },
    { key: 'REBEL_DESTROYER_MC40A', category: 'DESTROYER' },
    { key: 'REBEL_DESTROYER_MC75', category: 'DESTROYER' },
    { key: 'REBEL_CRUISER_MC80', category: 'CRUISER' },
  ],
  GALACTIC_EMPIRE: [
    { key: 'EMPIRE_SHUTTLE_LAMBDA', category: 'CIVIL' },
    { key: 'EMPIRE_FREIGHTER_ZETA', category: 'FREIGHTER' },
    { key: 'EMPIRE_FREIGHTER_ETA', category: 'FREIGHTER' },
    { key: 'EMPIRE_FREIGHTER_MOSE', category: 'FREIGHTER' },
    { key: 'EMPIRE_FIGHTER_TIE_LN', category: 'FIGHTER', hullPrice: 110 },
    { key: 'EMPIRE_FIGHTER_TIE_INTERCEPTOR', category: 'FIGHTER', hullPrice: 120 },
    { key: 'EMPIRE_FIGHTER_TIE_SA', category: 'FIGHTER', hullPrice: 190 },
    { key: 'EMPIRE_CORVETTE_LISTENER', category: 'CORVETTE' },
    { key: 'EMPIRE_CORVETTE_LISTENER', category: 'CORVETTE', variant: CARTOGRAPHER_VARIANT },
    { key: 'EMPIRE_CORVETTE_RENDILI', category: 'CORVETTE' },
    { key: 'EMPIRE_CORVETTE_RAIDER', category: 'CORVETTE' },
    { key: 'EMPIRE_FRIGATE_LANCER', category: 'FRIGATE' },
    { key: 'EMPIRE_FRIGATE_ARDENT', category: 'FRIGATE' },
    { key: 'EMPIRE_DESTROYER_ARQUITENS', category: 'DESTROYER' },
    { key: 'EMPIRE_DESTROYER_ARRESTOR', category: 'DESTROYER' },
    { key: 'EMPIRE_CRUISER_IMPERIAL', category: 'CRUISER' },
  ],
};

/** Neutral hulls, sold at the Hutt post: neutral players pay the base price, faction players a surcharge. */
export const NEUTRAL_SHOP_CATALOG: FactionShopEntry[] = [
  { key: 'NEUTRAL_FREIGHTER_YT1300', category: 'FREIGHTER' },
  { key: 'NEUTRAL_FREIGHTER_YT3100', category: 'FREIGHTER' },
];

export function factionShopPrice(category: string, variant?: string): number {
  return FACTION_SHOP_OWN_PRICE[category] + (variant === CARTOGRAPHER_VARIANT ? CARTOGRAPHER_SURCHARGE : 0);
}
