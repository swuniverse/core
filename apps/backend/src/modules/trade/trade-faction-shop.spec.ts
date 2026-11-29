import { FACTION_SHOP_CATALOG, factionShopPrice } from './trade-faction-shop';

describe('faction shop prices', () => {
  it.each([
    ['FIGHTER', 280],
    ['FREIGHTER', 400],
    ['CORVETTE', 800],
    ['FRIGATE', 1400],
    ['DESTROYER', 2000],
    ['CRUISER', 2800],
  ])('%s costs %i', (category, price) => {
    expect(factionShopPrice(category)).toBe(price);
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
});
