import { Faction } from '../auth/index.js';

/**
 * Rang aus den insgesamt erworbenen Ansehenspunkten (Lifetime, nie verbraucht).
 *
 * Progressive Kurve auf etwa fünf Jahre: Schwelle(n) = 30.000 · ((n - 1) / 9)^1,6,
 * auf 100 gerundet. Rang 1 gilt ab 0 Punkten. Die Abstände wachsen mit jedem Rang.
 */
export const PRESTIGE_RANK_THRESHOLDS: readonly number[] = [
  0, 900, 2700, 5200, 8200, 11700, 15700, 20100, 24900, 30000,
];

const RANK_NAMES: Record<Faction, readonly string[]> = {
  [Faction.GALACTIC_EMPIRE]: [
    'Officer',
    'Jr. Lieutenant',
    '2nd Lieutenant',
    'Lieutenant',
    'Captain',
    'Major',
    'Commander',
    'Prefect',
    'Minister',
    'Regent',
  ],
  [Faction.REBEL_ALLIANCE]: [
    'Private',
    'Corporal',
    'Sergeant',
    'Lieutenant',
    'Captain',
    'Major',
    'Commander',
    'Colonel',
    'General',
    'High General',
  ],
};

export interface PrestigeRankDto {
  /** 1 bis 10 */
  level: number;
  name: string;
  /** Dateiname der Grafik unterhalb von `ranks/`, z. B. `I05.png`. */
  image: string;
  /** Ab dieser Lifetime-Summe gilt der Rang. */
  threshold: number;
  /** Schwelle des nächsten Rangs, `null` beim Höchstrang. */
  nextThreshold: number | null;
}

export function prestigeRankFor(
  faction: Faction,
  lifetimePrestige: number,
): PrestigeRankDto {
  let index = 0;
  PRESTIGE_RANK_THRESHOLDS.forEach((threshold, i) => {
    if (lifetimePrestige >= threshold) index = i;
  });
  const level = index + 1;
  const prefix = faction === Faction.GALACTIC_EMPIRE ? 'I' : 'A';
  return {
    level,
    name: RANK_NAMES[faction][index],
    image: `${prefix}${String(level).padStart(2, '0')}.png`,
    threshold: PRESTIGE_RANK_THRESHOLDS[index],
    nextThreshold: PRESTIGE_RANK_THRESHOLDS[index + 1] ?? null,
  };
}
