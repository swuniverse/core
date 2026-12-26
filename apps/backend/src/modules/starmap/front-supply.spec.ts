import { SUPPLY_GOODS, supplyOf } from './front-supply';

const SYSTEMS = [197, 198, 224, 226, 242];
const DAYS = Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(2026, 11, 26 + i)).toISOString().slice(0, 10));

describe('supplyOf', () => {
  it('asks for a different good in every front system each day', () => {
    for (const day of DAYS)
      expect(new Set(SYSTEMS.map((system) => supplyOf(day, system).commodityId)).size).toBe(SYSTEMS.length);
  });

  it('changes the good every day and goes through all goods and amounts', () => {
    const needs = DAYS.map((day) => supplyOf(day, 226));
    needs.slice(1).forEach((need, i) => expect(need.commodityId).not.toBe(needs[i].commodityId));
    expect(new Set(needs.map((n) => `${n.commodityId}:${n.amount}`)).size).toBe(SUPPLY_GOODS.length * 5);
  });

  it('never asks for Doonium or more than a small freighter carries', () => {
    for (const { commodityId, base, step } of SUPPLY_GOODS) {
      expect(commodityId).not.toBe(800000276);
      expect(base + 4 * step).toBeLessThanOrEqual(200);
    }
  });
});
