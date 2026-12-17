import { PRODUCTION_BOOST_RESEARCH_COMMODITY_IDS } from '@swuniverse/shared';
import { applyBugHunterBoost, BUG_HUNTER_COMMODITY_IDS, bugHunterOrderMessage } from './bug-hunter-award';
import { awardOrderMessage } from './faction-awards';

describe('bug hunter award', () => {
  it('boosts by 5 % per active boost and stacks', () => {
    expect(applyBugHunterBoost(100, 1)).toBe(105);
    expect(applyBugHunterBoost(100, 3)).toBe(115);
    expect(applyBugHunterBoost(100, 0)).toBe(100);
    expect(applyBugHunterBoost(-20, 2)).toBe(-20);
  });

  it('pays the fractional bonus with matching probability', () => {
    expect(applyBugHunterBoost(10, 1, 0.1)).toBe(11); // 0.5 bonus, roll below
    expect(applyBugHunterBoost(10, 1, 0.9)).toBe(10);
  });

  it('boosts Doonium, Kunststoff and Durastahl-Legierung by their catalog IDs', () => {
    expect([...BUG_HUNTER_COMMODITY_IDS].sort()).toEqual([...PRODUCTION_BOOST_RESEARCH_COMMODITY_IDS].sort());
  });

  it('names the player and sends no per-player award order', () => {
    expect(bugHunterOrderMessage('Han')).toContain('Danke Han für deine Suche nach Bugs!');
    expect(awardOrderMessage('CHAMBER_HUNTER_REBEL')).toBeNull();
  });
});
