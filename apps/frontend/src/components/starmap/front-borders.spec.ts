import type { CivilWarFrontDto } from '@swuniverse/shared';
import { frontLayout, borderPaths } from './front-borders';

const field = (
  cx: number,
  cy = 6,
  starSystemId: number | null = null,
  key = 'EMPTY_SPACE',
) => ({ cx, cy, starSystemId, fieldType: { key } });
const target = (
  cx: number,
  status: CivilWarFrontDto['status'],
  score: number,
): CivilWarFrontDto => ({
  systemId: cx,
  name: 'Test',
  cx,
  cy: 6,
  status,
  score,
  lastChange: null,
});
it.each([
  ['REBEL', 61, 4, '#ff4660', 'solid'],
  ['EMPIRE', -61, 4, '#349aff', 'solid'],
  ['REBEL_INFLUENCE', 60, 3, '#ff4660', 'dashed'],
  ['EMPIRE_INFLUENCE', -21, 3, '#349aff', 'dashed'],
  ['CONTESTED', 20, 2, '#ffc044', 'solid'],
] as const)(
  'outlines visible %s cells with a shared interior edge',
  (status, score, radius, color, kind) => {
    const fields = Array.from({ length: 6 }, (_, i) =>
      field(6 + i, 6, i === 0 ? 6 : null),
    );
    const { cells } = frontLayout(fields, [target(6, status, score)]);
    expect(cells.size).toBe(radius + 1);
    const paths = borderPaths(cells);
    expect(paths.find((p) => p.kind === kind)?.color).toBe(color);
    expect(paths.find((p) => p.kind === 'inner')?.d.match(/M/g)).toHaveLength(
      radius,
    );
  },
);
it('hides missing and unknown fields and rejects mismatched anchors', () => {
  const fields = [
    field(5, 6, 5),
    field(6, 6, null, 'UNKNOWN'),
    field(7, 6, 100),
  ];
  const layout = frontLayout(fields, [
    target(5, 'CONTESTED', 0),
    target(7, 'REBEL', 80),
  ]);
  expect(layout.targets.map((t) => t.systemId)).toEqual([5]);
  expect([...layout.cells.keys()].sort()).toEqual(['5:6', '7:6']);
  expect(frontLayout(fields, []).cells.size).toBe(0);
});
it('uses the nearest system and marks opposing ties independent of response order', () => {
  const fields = [field(4, 6, 4), field(5), field(6), field(7), field(8, 6, 8)];
  const targets = [target(4, 'REBEL', 74), target(8, 'EMPIRE_INFLUENCE', -50)];
  for (const order of [targets, [...targets].reverse()]) {
    const { cells } = frontLayout(fields, order);
    expect([5, 6, 7].map((x) => cells.get(x + ':6')?.side)).toEqual([
      'rebel',
      'contested',
      'empire',
    ]);
  }
});
