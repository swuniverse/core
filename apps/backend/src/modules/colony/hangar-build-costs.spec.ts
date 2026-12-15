import { hangarBuildCosts } from './hangar-build-costs';

it('scales the persisted unit price', () => {
  expect(hangarBuildCosts({ buildCosts: [{ commodityId: 800000276, amount: 30 }] }, 3))
    .toEqual([{ commodityId: 800000276, amount: 90 }]);
});

it('treats explicitly empty costs as free', () => {
  expect(hangarBuildCosts({ buildCosts: [] }, 2)).toEqual([]);
});
