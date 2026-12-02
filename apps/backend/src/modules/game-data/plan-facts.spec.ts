import { plannedSensorRange, plannedTorpedo, plannedWeaponDamage } from './plan-facts';

describe('plan facts', () => {
  it('reaches as far as the best sensor module, and 3 fields without one', () => {
    expect(plannedSensorRange([])).toBe(3);
    expect(plannedSensorRange([{ shipyardType: 'SENSORS', level: 1, baseSensorRange: 2 }])).toBe(2);
    expect(plannedSensorRange([{ shipyardType: 'SENSORS', level: 3, baseSensorRange: 2 }, { shipyardType: 'SENSORS', level: 2, baseSensorRange: 6 }, { shipyardType: 'HULL', level: 9 }])).toBe(7);
  });

  it('adds the energy weapons of a volley with level scaling and the damage factor of the category', () => {
    const formulas = { levelScaling: 0.2, categoryDamage: 2.5, baseMultiplier: 1 };
    // Heavy turbolaser (25) at level 2: 25 * 1.2 * 2.5 = 75.
    expect(plannedWeaponDamage([{ shipyardType: 'ENERGY_WEAPON', level: 2, baseDamage: 25 }], formulas)).toBe(75);
    // Torpedo launchers do not count, a second energy weapon does.
    expect(
      plannedWeaponDamage(
        [{ shipyardType: 'ENERGY_WEAPON', level: 1, baseDamage: 15 }, { shipyardType: 'ENERGY_WEAPON', level: 1, baseDamage: 15 }, { shipyardType: 'TORPEDO_BANK', level: 2, baseDamage: 30 }],
        formulas,
      ),
    ).toBe(76);
    expect(plannedWeaponDamage([], formulas)).toBe(0);
  });

  it('names the best loadable torpedo with its damage, only for ships with a launcher', () => {
    const types = [
      { level: 1, baseDamage: 90, compatibleShipCategories: ['FIGHTER', 'CORVETTE'] },
      { level: 3, baseDamage: 210, compatibleShipCategories: ['CORVETTE'] },
      { level: 4, baseDamage: 300, compatibleShipCategories: ['CRUISER'] },
    ];
    const launcher = [{ shipyardType: 'TORPEDO_BANK', level: 1 }];
    expect(plannedTorpedo(launcher, 'CORVETTE', types)).toEqual({ level: 3, damage: 210 });
    expect(plannedTorpedo(launcher, 'FIGHTER', types)).toEqual({ level: 1, damage: 90 });
    expect(plannedTorpedo([{ shipyardType: 'TORPEDO_BANK', level: 1, torpedoFactor: 1.5 }], 'CORVETTE', types)).toEqual({ level: 3, damage: 315 });
    expect(plannedTorpedo([{ shipyardType: 'ENERGY_WEAPON', level: 1 }], 'CORVETTE', types)).toBeNull();
    expect(plannedTorpedo(launcher, 'FREIGHTER', types)).toBeNull();
  });
});
