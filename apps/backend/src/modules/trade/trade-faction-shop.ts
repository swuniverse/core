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

/** Prestige price of a ship class; posts only sell to their own faction. */
export const FACTION_SHOP_OWN_PRICE: Record<string, number> = {
  CIVIL: 280,
  FIGHTER: 280,
  FREIGHTER: 400,
  CORVETTE: 800,
  FRIGATE: 1400,
  DESTROYER: 2000,
  CRUISER: 2800,
};

/** The cartographer variant: standard fit plus an Astrometrie-Labor, for a surcharge. */
export const CARTOGRAPHER_VARIANT = 'KARTOGRAF';
export const CARTOGRAPHER_SURCHARGE = 50;

export type FactionShopEntry = { key: string; category: string; variant?: typeof CARTOGRAPHER_VARIANT };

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
  ],
  GALACTIC_EMPIRE: [
    { key: 'EMPIRE_SHUTTLE_LAMBDA', category: 'CIVIL' },
    { key: 'EMPIRE_FREIGHTER_ZETA', category: 'FREIGHTER' },
    { key: 'EMPIRE_FREIGHTER_ETA', category: 'FREIGHTER' },
    { key: 'EMPIRE_FREIGHTER_MOSE', category: 'FREIGHTER' },
    { key: 'EMPIRE_FIGHTER_TIE_LN', category: 'FIGHTER' },
    { key: 'EMPIRE_FIGHTER_TIE_INTERCEPTOR', category: 'FIGHTER' },
    { key: 'EMPIRE_FIGHTER_TIE_SA', category: 'FIGHTER' },
    { key: 'EMPIRE_CORVETTE_LISTENER', category: 'CORVETTE' },
    { key: 'EMPIRE_CORVETTE_LISTENER', category: 'CORVETTE', variant: CARTOGRAPHER_VARIANT },
    { key: 'EMPIRE_CORVETTE_RENDILI', category: 'CORVETTE' },
    { key: 'EMPIRE_CORVETTE_RAIDER', category: 'CORVETTE' },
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
