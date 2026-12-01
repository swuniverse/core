import { hangarBuildCosts } from './hangar-build-costs';

describe('hangarBuildCosts', () => {
  const items: Record<number, { outputAmount: number; costs: Array<{ commodityId: number; amount: number }> }> = {
    10101: { outputAmount: 1, costs: [{ commodityId: 2, amount: 10 }, { commodityId: 4, amount: 5 }] },
    10201: { outputAmount: 1, costs: [{ commodityId: 2, amount: 6 }] },
  };
  const lookup = (id: number) => items[id];

  it('converts the standard modules to raw resources instead of requiring modules', () => {
    const costs = hangarBuildCosts({ buildCosts: [], defaultModuleCommodityIds: [10101, 10201] }, 2, lookup);
    expect(costs).toEqual(
      expect.arrayContaining([
        { commodityId: 2, amount: 32 },
        { commodityId: 4, amount: 10 },
      ]),
    );
    expect(costs.some((cost) => cost.commodityId >= 10_000)).toBe(false);
  });

  it('keeps explicit raw build costs untouched', () => {
    expect(hangarBuildCosts({ buildCosts: [{ commodityId: 2, amount: 30 }], defaultModuleCommodityIds: [10101] }, 3, lookup)).toEqual([
      { commodityId: 2, amount: 90 },
    ]);
  });
});
