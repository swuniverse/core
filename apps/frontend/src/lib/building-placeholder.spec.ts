import { describe, expect, it } from 'vitest';
import { buildingImage } from './assets';

describe('building placeholders', () => {
  it('shows the name placeholder for buildings without own art, also on water terrain', () => {
    expect(buildingImage(25010100)).toMatch(/platzhalter-gen-gewaechshaus\.png$/);
    expect(buildingImage(25020300, 'night')).toMatch(/platzhalter-gen-nerf-zucht\.png$/);
    expect(buildingImage(28120302)).toMatch(/platzhalter-gen-feucht-kryo-nerf-zucht\.png$/);
    expect(buildingImage(23040300)).toMatch(/platzhalter-klimakontrollstation\.png$/);
  });

  it('keeps the regular art of the base farm', () => {
    expect(buildingImage(21010100)).not.toContain('platzhalter');
  });
});
