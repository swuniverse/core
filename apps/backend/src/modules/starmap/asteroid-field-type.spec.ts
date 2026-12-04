import { asteroidClassIdForFieldTypeKey } from './asteroid-field-type';

describe('asteroidClassIdForFieldTypeKey', () => {
  it('maps asteroid field types to their class id', () => {
    expect(asteroidClassIdForFieldTypeKey('duennes_asteroidenfeld_701')).toBe(701);
    expect(asteroidClassIdForFieldTypeKey('mittleres_asteroidenfeld_702')).toBe(702);
    expect(asteroidClassIdForFieldTypeKey('dichtes_asteroidenfeld_703')).toBe(703);
  });

  it('ignores other field types', () => {
    expect(asteroidClassIdForFieldTypeKey('weltraum_1')).toBeNull();
    expect(asteroidClassIdForFieldTypeKey('ASTEROID_CLUSTER')).toBeNull();
    expect(asteroidClassIdForFieldTypeKey(undefined)).toBeNull();
  });
});
