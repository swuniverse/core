import { describe, expect, it } from 'vitest';

import { moduleReactorLoad, shipReactorLoad } from './reactor-load.js';

describe('reactor load', () => {
  const gun = (moduleLevel: number) => ({ shipyardType: 'ENERGY_WEAPON', moduleLevel, reactorLoad: 20 });
  const droid = (moduleLevel: number) => ({ shipyardType: 'COMPUTER', moduleLevel, reactorLoad: 5 });

  it('is the value of the module at the size of the ship and moves by 3 per level', () => {
    expect(moduleReactorLoad(gun(4), 4)).toBe(20);
    expect(moduleReactorLoad(gun(5), 4)).toBe(23);
    expect(moduleReactorLoad(gun(3), 4)).toBe(17);
  });

  it('counts a hull of size 0 like size 1', () => expect(moduleReactorLoad(gun(1), 0)).toBe(20));

  it('is lower with a better droid and never negative', () => {
    expect(moduleReactorLoad(droid(3), 2)).toBe(2);
    expect(moduleReactorLoad(droid(1), 2)).toBe(8);
    expect(moduleReactorLoad(droid(5), 2)).toBe(0);
  });

  it('ignores the level of special modules and modules without a load', () => {
    expect(moduleReactorLoad({ shipyardType: 'SPECIAL', moduleLevel: 1, reactorLoad: 35 }, 5)).toBe(35);
    expect(moduleReactorLoad({ shipyardType: 'HULL', moduleLevel: 5 }, 2)).toBe(0);
  });

  it('adds up', () => expect(shipReactorLoad([gun(2), droid(2)], 2)).toBe(25));
});
