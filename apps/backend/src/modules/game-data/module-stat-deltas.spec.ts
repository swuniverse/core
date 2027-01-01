import { moduleStatDeltas } from './module-stat-deltas';

describe('moduleStatDeltas', () => {
  it('gives armour and shields as percent of the class value, whatever the level', () => {
    expect(moduleStatDeltas({ category: 'HULL', public: { baseHullPoints: 100 }, secret: {} }, 3)).toEqual({ hullPercent: 100 });
    expect(moduleStatDeltas({ category: 'SHIELDS', public: {}, secret: { baseShieldStrength: 50 } }, 1)).toEqual({ shieldPercent: 50 });
  });

  it('separates EPS from reactor output and ignores modules without figures', () => {
    expect(moduleStatDeltas({ category: 'SPECIAL', public: { baseEpsCapacity: 30 }, secret: {} }, 1)).toEqual({ eps: 30 });
    expect(moduleStatDeltas({ category: 'SPECIAL', public: { baseReactorOutput: 8 }, secret: {} }, 1)).toEqual({ reactor: 8 });
    expect(moduleStatDeltas({ category: 'WEAPONS', public: {}, secret: {} }, 1)).toEqual({});
  });

  it('gives a sensor its absolute range, a blaster its scaled damage and a launcher its torpedo factor', () => {
    expect(moduleStatDeltas({ category: 'SENSORS', public: { baseSensorRange: 3 }, secret: {} }, 3)).toEqual({ sensorRange: 5 });
    expect(moduleStatDeltas({ category: 'WEAPONS', public: {}, secret: { baseDamage: 25 } }, 2)).toEqual({ weaponDamage: 30 });
    expect(moduleStatDeltas({ category: 'WEAPONS', public: {}, secret: { baseDamage: 30, weaponFamily: 'TORPEDO', projectileDamageMultiplier: 1.5 } }, 1)).toEqual({ torpedoFactor: 1.5 });
  });
});
