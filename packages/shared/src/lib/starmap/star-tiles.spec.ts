import { describe, expect, it } from 'vitest';

import { buildStarTileLayers, sunZoneAt } from './star-tiles.js';

describe('sunZoneAt', () => {
  // Geonosis: blue dwarf 4×4 centred on 13|13 covers 11–14 × 11–14, as the starmap draws it.
  const geonosis = buildStarTileLayers({
    system: { systemTypeId: 1032, maxX: 20, maxY: 20 },
    celestialObjects: [{ id: 1, classId: 9001, posX: 7, posY: 7 }, { id: 2, classId: 9002, posX: 13, posY: 13 }],
  });

  it('uses the starmap tile areas', () => {
    expect(geonosis.map((layer) => [layer.key, layer.center, layer.config.gridSize])).toEqual([
      ['primary', { x: 7, y: 7 }, 4],
      ['secondary', { x: 13, y: 13 }, 4],
    ]);
  });

  it('makes the outer ring corona and the inner fields core', () => {
    for (const [x, y] of [[11, 11], [12, 11], [13, 11], [14, 11], [11, 14], [14, 13]]) expect(sunZoneAt(geonosis, x, y)).toBe('corona');
    for (const [x, y] of [[12, 12], [13, 12], [12, 13], [13, 13]]) expect(sunZoneAt(geonosis, x, y)).toBe('core');
    for (const [x, y] of [[15, 11], [10, 11], [11, 10]]) expect(sunZoneAt(geonosis, x, y)).toBeNull();
  });

  it('gives a 5×5 sun a 3×3 core', () => {
    const giant = buildStarTileLayers({ system: { systemTypeId: 1049, maxX: 20, maxY: 20 }, celestialObjects: [{ id: 1, classId: 9001, posX: 10, posY: 10 }] });
    expect(sunZoneAt(giant, 8, 8)).toBe('corona');
    expect(sunZoneAt(giant, 9, 9)).toBe('core');
    expect(sunZoneAt(giant, 11, 11)).toBe('core');
    expect(sunZoneAt(giant, 12, 10)).toBe('corona');
  });

  it('makes a 2×2 neutron star core only', () => {
    const neutron = buildStarTileLayers({ system: { systemTypeId: 1067, maxX: 20, maxY: 20 }, celestialObjects: [{ id: 1, classId: 9001, posX: 10, posY: 10 }] });
    for (const [x, y] of [[9, 9], [10, 9], [9, 10], [10, 10]]) expect(sunZoneAt(neutron, x, y)).toBe('core');
    expect(sunZoneAt(neutron, 11, 10)).toBeNull();
  });
});
