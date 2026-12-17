/**
 * Award "Kammerjäger" (`CHAMBER_HUNTER_REBEL` / `_EMPIRE`): the admin names the player who found the most
 * bugs of the month. Everyone gets an order 66 with the player's name, the winner gets +5 % production of
 * Doonium (2), Kunststoff (4) and Durastahl-Legierung (21) for 30 days. Every grant stacks.
 */
export const BUG_HUNTER_AWARD = 'CHAMBER_HUNTER';
export const BUG_HUNTER_BOOST_DAYS = 30;
export const BUG_HUNTER_BOOST_PERCENT = 5;
/** Katalog-IDs (vor der Katalogmigration 2, 4, 21). */
export const BUG_HUNTER_COMMODITY_IDS: readonly number[] = [800000276, 800000343, 800000284];

export function bugHunterOrderMessage(playerName: string): string {
  return `Danke ${playerName} für deine Suche nach Bugs! Du hast diesen Monat mit Abstand die meisten gefunden!`;
}

export const BUG_HUNTER_ORDER_EFFECT = 'Effekt: 30 Tage +5 % auf die Produktion von Doonium, Kunststoff und Durastahl';

/**
 * Boosted amount of a produced commodity. Storage holds whole numbers, so the fractional part of the bonus
 * is paid out with matching probability (`random` in [0, 1)).
 */
export function applyBugHunterBoost(amount: number, activeBoosts: number, random: number = Math.random()): number {
  if (amount <= 0 || activeBoosts <= 0) return amount;
  const bonus = (amount * BUG_HUNTER_BOOST_PERCENT * activeBoosts) / 100;
  const whole = Math.floor(bonus);
  return amount + whole + (random < bonus - whole ? 1 : 0);
}
