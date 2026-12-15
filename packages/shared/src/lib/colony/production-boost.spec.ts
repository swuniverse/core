import { describe, expect, it } from 'vitest';

import {
  applyProductionBoost,
  applyResearchBoostCost,
  getProductionBoostState,
  isProductionBoostedBuilding,
  productionBoostStartDate,
} from './production-boost.js';

/** Mittag in Berlin am Kalendertag `start + offset`. */
function day(start: string, offset: number): Date {
  const [y, m, d] = start.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset, 11, 0, 0));
}

describe('production boost schedule', () => {
  const created = '2027-01-10T10:00:00Z';

  it.each([
    [0, 3],
    [99, 3],
    [100, 2.9],
    [109, 2.9],
    [110, 2.8],
    [279, 1.2],
    [280, 1.1],
    [289, 1.1],
  ])('day %i has factor %s', (offset, factor) => {
    expect(getProductionBoostState(created, day('2027-01-10', offset))?.factor).toBe(factor);
  });

  it('ends on day 290', () => {
    expect(getProductionBoostState(created, day('2027-01-10', 290))).toBeNull();
  });

  it('reports the next step and the end date', () => {
    const state = getProductionBoostState(created, day('2027-01-10', 5));
    expect(state).toMatchObject({
      nextFactor: 2.9,
      nextStepDate: '2027-04-20',
      endDate: '2027-10-27',
      startDate: '2027-01-10',
    });
    expect(getProductionBoostState(created, day('2027-01-10', 285))).toMatchObject({
      nextFactor: 1,
      nextStepDate: '2027-10-27',
    });
  });

  it('starts existing accounts on the launch day', () => {
    expect(productionBoostStartDate('2025-03-01T00:00:00Z')).toBe('2026-12-07');
    const state = getProductionBoostState('2025-03-01T00:00:00Z', day('2026-12-07', 100));
    expect(state?.factor).toBe(2.9);
    expect(state?.nextStepDate).toBe('2027-03-27');
  });

  it('counts calendar days in Berlin', () => {
    // 23:30 UTC on 9 Jan is already 10 Jan in Berlin.
    expect(productionBoostStartDate('2027-01-09T23:30:00Z')).toBe('2027-01-10');
  });
});

describe('applyProductionBoost', () => {
  it('scales and rounds magnitudes up', () => {
    expect(applyProductionBoost(5, 3)).toBe(15);
    expect(applyProductionBoost(-3, 3)).toBe(-9);
    expect(applyProductionBoost(3, 1.1)).toBe(4);
    expect(applyProductionBoost(-3, 1.1)).toBe(-4);
    expect(applyProductionBoost(10, 1.1)).toBe(11);
    expect(applyProductionBoost(5, 1)).toBe(5);
  });
});

describe('isProductionBoostedBuilding', () => {
  it('matches chain producers only', () => {
    expect(isProductionBoostedBuilding([{ commodityId: 800000276, amount: 5 }])).toBe(true);
    expect(isProductionBoostedBuilding([{ commodityId: 800000336, amount: -3 }, { commodityId: 800000343, amount: 4 }])).toBe(true);
    // Beskar-Anlage consumes Phrik and Durastahl but produces Beskar.
    expect(isProductionBoostedBuilding([
      { commodityId: 800000277, amount: -3 },
      { commodityId: 800000284, amount: -4 },
      { commodityId: 800000335, amount: 1 },
    ])).toBe(false);
  });
});

describe('applyResearchBoostCost', () => {
  const boost = getProductionBoostState('2027-01-10T10:00:00Z', day('2027-01-10', 3));
  it('triples resource researches during the boost', () => {
    expect(applyResearchBoostCost(10, 800000276, boost)).toBe(30);
    expect(applyResearchBoostCost(12, 800000284, boost)).toBe(36);
  });
  it('leaves hypermatter and research points alone', () => {
    expect(applyResearchBoostCost(30, 800000353, boost)).toBe(30);
    expect(applyResearchBoostCost(100, 800000248, boost)).toBe(100);
  });
  it('does nothing without boost', () => {
    expect(applyResearchBoostCost(10, 800000276, null)).toBe(10);
  });
});
