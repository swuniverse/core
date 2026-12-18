import { describe, expect, it } from 'vitest';

import { clearDomeOffDomeTerrain } from './dome.js';

describe('clearDomeOffDomeTerrain', () => {
  it('drops the dome once a cleared crater is filled up', () => {
    const field = { terrainTileId: 'G617', hasDome: true, domeFinishesAt: new Date() };
    clearDomeOffDomeTerrain(field);
    expect(field).toMatchObject({ hasDome: false, domeFinishesAt: null });
  });

  it('keeps the dome on dome terrain', () => {
    const field = { terrainTileId: 'G612', hasDome: true, domeFinishesAt: null };
    clearDomeOffDomeTerrain(field);
    expect(field.hasDome).toBe(true);
  });
});
