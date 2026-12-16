import { describe, expect, it } from 'vitest';

import { resolveBuildingEpsProc } from './solar-buildings.js';

describe('resolveBuildingEpsProc', () => {
  it('scales solar buildings with the colony solar output', () => {
    expect(resolveBuildingEpsProc(800300271, 16, 2400)).toBe(24);
    expect(resolveBuildingEpsProc(800300285, 72, 2000)).toBe(90);
  });

  it('falls back to the catalog value without solar output or for other buildings', () => {
    expect(resolveBuildingEpsProc(800300271, 16, null)).toBe(16);
    expect(resolveBuildingEpsProc(800300013, -5, 2400)).toBe(-5);
  });
});
