import { describe, expect, it } from 'vitest';

import { applyBonusMarkerYield } from './bonus-marker-yield.js';

const building = {
  epsProc: 8,
  bevPro: 4,
  production: [
    { commodityId: 800000001, amount: 6 },
    { commodityId: 800000276, amount: 3 },
    { commodityId: 800000353, amount: -2 },
  ],
};

describe('applyBonusMarkerYield', () => {
  it('leaves the building untouched without a marker or for KYBER', () => {
    expect(applyBonusMarkerYield(building, null)).toBe(building);
    expect(applyBonusMarkerYield(building, 'KYBER')).toEqual(building);
  });

  it('doubles only the positive energy output on ENERGY', () => {
    expect(applyBonusMarkerYield(building, 'ENERGY').epsProc).toBe(16);
    expect(
      applyBonusMarkerYield({ ...building, epsProc: -4 }, 'ENERGY').epsProc,
    ).toBe(-4);
  });

  it('doubles housing on ATTRACTIVE', () => {
    expect(applyBonusMarkerYield(building, 'ATTRACTIVE').bevPro).toBe(8);
  });

  it('doubles every positive output on PHRIK, consumption stays', () => {
    expect(applyBonusMarkerYield(building, 'PHRIK').production).toEqual([
      { commodityId: 800000001, amount: 12 },
      { commodityId: 800000276, amount: 6 },
      { commodityId: 800000353, amount: -2 },
    ]);
  });

  it.each(['FERTILE', 'FERTILE_WATER'])('doubles only food on %s', (marker) => {
    expect(applyBonusMarkerYield(building, marker).production).toEqual([
      { commodityId: 800000001, amount: 12 },
      { commodityId: 800000276, amount: 3 },
      { commodityId: 800000353, amount: -2 },
    ]);
  });
});
