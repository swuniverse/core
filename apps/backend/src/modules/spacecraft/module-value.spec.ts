import { moduleValue } from './module-value';

describe('moduleValue (STU ModuleValueCalculator)', () => {
  // STU torpedo bank factors: upgrade 150, downgrade 100, default 0 on base 200.
  const launcher = (level: number) => ({ level, upgradeFactor: 150, downgradeFactor: 100, defaultFactor: 0 });

  it('scales the base by the module level against the ship class module level', () => {
    expect(moduleValue(3, launcher(3), 200)).toBe(200);
    expect(moduleValue(3, launcher(4), 200)).toBe(500);
    expect(moduleValue(3, launcher(2), 200)).toBe(0);
    expect(moduleValue(1, { level: 1, upgradeFactor: 200, downgradeFactor: 50, defaultFactor: 50 }, 200)).toBe(300);
  });
});
