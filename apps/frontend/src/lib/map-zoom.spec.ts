import { fitScale } from './map-zoom';

describe('fitScale', () => {
  it('fits the limiting side of the map into the viewport', () => {
    expect(fitScale({ width: 900, height: 600 }, { width: 1200, height: 1200 })).toBe(0.5);
    expect(fitScale({ width: 600, height: 900 }, { width: 1200, height: 600 })).toBe(0.5);
  });

  it('has no bound while the viewport or map has no size', () => {
    expect(fitScale({ width: 0, height: 600 }, { width: 100, height: 100 })).toBeNull();
    expect(fitScale({ width: 900, height: 600 }, { width: 0, height: 0 })).toBeNull();
  });
});
