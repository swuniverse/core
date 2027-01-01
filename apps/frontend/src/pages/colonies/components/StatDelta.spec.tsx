import { render } from '@testing-library/react';
import { getReactorLoad, getSelectedModuleDeltas, StatDelta } from './PanelShipyard';

describe('designer stat deltas', () => {
  it('adds up what the chosen modules contribute, armour and shields in percent of the class', () => {
    const base = { baseHull: 1000, baseShield: 500, standardLevel: 2 };
    const modules = [
      { commodityId: 1, moduleLevel: 3, statDeltas: { hullPercent: 10, shieldPercent: 20 } },
      { commodityId: 2, moduleLevel: 2, statDeltas: { hullPercent: 5 } },
      { commodityId: 3, statDeltas: { eps: 9 } },
    ] as never;
    const total = getSelectedModuleDeltas(modules, [{ slotId: 'a', commodityId: 1 }, { slotId: 'b', commodityId: 2 }] as never, base);
    // Level 3 on size 2: 10 + 3 % of 1000 and 20 + 3 % of 500, plus the second armour at its standard level.
    expect(total).toEqual({ hull: 180, shield: 115 });
  });

  it('shows no armour bonus on classes with a fixed hull', () => {
    const modules = [{ commodityId: 1, moduleLevel: 1, statDeltas: { hullPercent: 10 } }] as never;
    expect(getSelectedModuleDeltas(modules, [{ slotId: 'a', commodityId: 1 }] as never, { baseHull: 150, standardLevel: 1, fixedHull: true })).toEqual({});
  });

  it('takes the best sensor against the class base, and scales blasters with the class damage factor', () => {
    const modules = [
      { commodityId: 1, statDeltas: { sensorRange: 4 } },
      { commodityId: 2, statDeltas: { sensorRange: 5 } },
      { commodityId: 3, statDeltas: { weaponDamage: 12 } },
      { commodityId: 4, statDeltas: { weaponDamage: 12 } },
    ] as never;
    const picks = (...ids: number[]) => ids.map((commodityId, i) => ({ slotId: `s${i}`, commodityId })) as never;
    expect(getSelectedModuleDeltas(modules, picks(1, 2), { baseSensorRange: 3 })).toEqual({ sensorRange: 2 });
    expect(getSelectedModuleDeltas(modules, picks(1), { baseSensorRange: 6 }).sensorRange).toBe(-2);
    expect(getSelectedModuleDeltas(modules, picks(3, 4), { damageFactor: 2.5 })).toEqual({ weaponDamage: 60 });
  });

  it('gives a sublight drive a change relative to the hull evade value: standard 0, 10 % per level, faction bonus on top', () => {
    const drive = (moduleLevel: number, evadeBonus = 0) => [{ commodityId: 9, shipyardType: 'SUBLIGHT_DRIVE', moduleLevel, statDeltas: { evadeBonus } }] as never;
    const pick = [{ slotId: 'a', commodityId: 9 }] as never;
    const base = { baseEvadeChance: 20, standardLevel: 2 };
    expect(getSelectedModuleDeltas(drive(2), pick, base).evadeChance).toBe(0);
    expect(getSelectedModuleDeltas(drive(3), pick, base).evadeChance).toBe(2);
    expect(getSelectedModuleDeltas(drive(1), pick, base).evadeChance).toBe(-2);
    expect(getSelectedModuleDeltas(drive(2, 10), pick, base).evadeChance).toBe(2);
    expect(getSelectedModuleDeltas(drive(1, 10), pick, base).evadeChance).toBe(0);
    expect(getSelectedModuleDeltas(drive(3, 10), pick, base).evadeChance).toBe(4);
    expect(getSelectedModuleDeltas(drive(3), pick, { baseEvadeChance: 1, standardLevel: 2 }).evadeChance).toBe(1);
  });

  it('adds up the reactor load at the size of the hull and reports an overload', () => {
    const modules = [
      { commodityId: 1, shipyardType: 'SHIELDS', moduleLevel: 2, reactorLoad: 60 },
      { commodityId: 2, shipyardType: 'ENERGY_WEAPON', moduleLevel: 3, reactorLoad: 38 },
    ] as never;
    const layout = (reactorLimit: number | null) => ({ baseStats: { standardLevel: 2, reactorLimit } }) as never;
    const both = [{ slotId: 'a', commodityId: 1 }, { slotId: 'b', commodityId: 2 }];
    expect(getReactorLoad(layout(100), modules, both.slice(0, 1))).toEqual({ load: 60, limit: 100, overloaded: false });
    expect(getReactorLoad(layout(100), modules, both)).toEqual({ load: 101, limit: 100, overloaded: true });
    expect(getReactorLoad(layout(null), modules, both).overloaded).toBe(false);
  });

  it('shows a rise green with plus and a drop red with minus, and nothing for no change', () => {
    const { container, rerender } = render(<span>436<StatDelta value={22} /></span>);
    const up = container.querySelector('span span');
    expect(up?.textContent).toBe('+22');
    expect(up?.className).toContain('text-green-400');
    rerender(<span>436<StatDelta value={-4} suffix="%" /></span>);
    const down = container.querySelector('span span');
    expect(down?.textContent).toBe('−4%');
    expect(down?.className).toContain('text-red-400');
    rerender(<span>436<StatDelta value={0} /></span>);
    expect(container.querySelector('span span')).toBeNull();
  });
});
