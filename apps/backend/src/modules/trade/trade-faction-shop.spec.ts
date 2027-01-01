import { loadRealGameData } from '../game-data/testing/real-game-data';
import { FACTION_SHOP_CATALOG, factionShopPrice, isShopEntryAvailable, NEUTRAL_SHOP_CATALOG } from './trade-faction-shop';

describe('faction shop prices', () => {
  it.each([
    ['FIGHTER', 220],
    ['CIVIL', 220],
    ['FREIGHTER', 320],
    ['CORVETTE', 800],
    ['FRIGATE', 1600],
    ['DESTROYER', 3350],
    ['CRUISER', 8000],
  ])('%s costs %i', (category, price) => {
    expect(factionShopPrice(category)).toBe(price);
  });

  it('sells exactly the mass-produced fighters as hulls, priced like their build costs', () => {
    const gameData = loadRealGameData();
    const units = (key: string) => gameData.getHangarShipDef(key)!.buildCosts.reduce((sum, cost) => sum + cost.amount, 0);
    for (const entry of Object.values(FACTION_SHOP_CATALOG).flat()) {
      expect([entry.key, entry.hullPrice !== undefined]).toEqual([entry.key, gameData.isMassProduced(entry)]);
      if (entry.hullPrice === undefined) continue;
      const share = units(entry.key) / units('REBEL_FIGHTER_X_WING');
      expect(Math.abs(entry.hullPrice / factionShopPrice('FIGHTER') - share)).toBeLessThan(0.02);
      const hull = gameData.getCommodity(gameData.getHangarShipDef(entry.key)!.hangarCommodityId);
      expect(hull).toMatchObject({ isBeamable: true, visible: true, bound: true, isTradeable: false });
    }
  });

  it('charges 50 extra for the cartographer variant', () => {
    expect(factionShopPrice('CORVETTE', 'KARTOGRAF')).toBe(850);
  });

  it('offers three fighters and three corvettes per faction', () => {
    for (const entries of Object.values(FACTION_SHOP_CATALOG)) {
      expect(entries.filter((entry) => entry.category === 'FIGHTER')).toHaveLength(3);
      expect(entries.filter((entry) => entry.category === 'CORVETTE' && !entry.variant)).toHaveLength(3);
    }
  });

  it('offers one cartographer per faction', () => {
    for (const entries of Object.values(FACTION_SHOP_CATALOG)) {
      expect(entries.filter((entry) => entry.variant === 'KARTOGRAF')).toHaveLength(1);
    }
  });
  it('lists two frigates, two destroyers and one cruiser per faction and sells all of them', () => {
    for (const entries of Object.values(FACTION_SHOP_CATALOG)) {
      expect(entries.filter((entry) => entry.category === 'FRIGATE')).toHaveLength(2);
      expect(entries.filter((entry) => entry.category === 'DESTROYER')).toHaveLength(2);
      expect(entries.filter((entry) => entry.category === 'CRUISER')).toHaveLength(1);
      for (const entry of entries) {
        expect(isShopEntryAvailable(entry)).toBe(true);
      }
    }
    expect([...Object.values(FACTION_SHOP_CATALOG).flat(), ...NEUTRAL_SHOP_CATALOG].every(isShopEntryAvailable)).toBe(true);
  });
});
