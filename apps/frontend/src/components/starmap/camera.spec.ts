import { detailLevel, pinch, zoomAt } from './camera';

it('keeps the pinched world position at the moving midpoint, including at the scale limit', () => {
  const camera = { viewX: 20, viewY: 10, scale: 2, minScale: 1 };
  const anchor = pinch(
    new Map([
      [1, { x: 10, y: 20 }],
      [2, { x: 30, y: 40 }],
    ]),
  )!;
  zoomAt(camera, 0.1, anchor, { x: 40, y: 50 });
  expect(camera).toMatchObject({ scale: 1, viewX: -10, viewY: -25 });
});
it('changes detail levels at the grid and system thresholds', () => {
  expect([0.1, 0.3, 0.5, 1.2, 3].map(detailLevel)).toEqual([
    'galaxy',
    'region',
    'sector',
    'local',
    'system',
  ]);
});
