// SWN-NA3S – isoliertes Rechenmodell für ein System. Keine Spielserverlogik.
import assert from 'node:assert/strict';
import test from 'node:test';

function day(start, actions, limit = 15) {
  const seen = new Set();
  const used = new Map();
  let score = start;
  return actions.map(([side, account, points]) => {
    const key = [account, points].join('/');
    const total = (used.get(side) ?? 0) + points;
    const next = score + side * points;
    if (seen.has(key) || total > limit || Math.abs(next) > 100) return score;
    seen.add(key);
    used.set(side, total);
    score = next;
    return score;
  });
}

function team(side, count) {
  return Array.from({ length: count }, (_, i) =>
    [2, 3].map((points) => [side, side * (i + 1), points]),
  ).flat();
}

for (const side of [-1, 1]) {
  test('Grenzen und Wiederholung für Richtung ' + side, () => {
    const [scan, cargo] = team(side, 1);
    for (const boundary of [20, 60]) {
      assert.deepEqual(
        day(side * (boundary - 2), [scan, scan, cargo, cargo]),
        [boundary, boundary, boundary + 3, boundary + 3].map((n) => side * n),
      );
    }
    assert.deepEqual(day(side * 98, [cargo, scan]), [side * 98, side * 100]);
    assert.deepEqual(day(side * 99, [scan, cargo]), [side * 99, side * 99]);
  });

  test('Restbudget und unabhängiges Gegenbudget für Richtung ' + side, () => {
    const scans = team(side, 8).filter((a) => a[2] === 2);
    const cargo = team(side, 1)[1];
    assert.equal(day(0, [...scans, cargo]).at(-1), side * 14);
    assert.deepEqual(
      day(0, [...scans.slice(0, 6), cargo, ...team(-side, 3)]).slice(6),
      [15, 13, 10, 8, 5, 3, 0].map((n) => (n === 0 ? 0 : side * n)),
    );
  });
}

for (const [rebels, empire, limit, days, expected] of [
  [10, 0, Infinity, 2, 100],
  [10, 0, 15, 5, 75],
  [0, 10, 15, 5, -75],
  [1, 0, 15, 13, 65],
  [3, 1, 15, 7, 70],
  [10, 3, 15, 30, 0],
  [1, 1, 15, 30, 0],
]) {
  test(`${rebels} gegen ${empire}, Limit ${limit}, Tagesende ${days}`, () => {
    const actions = [...team(1, rebels), ...team(-1, empire)];
    let score = 0;
    for (let d = 0; d < days; d++) {
      assert.ok(Math.abs(score) <= 60);
      score = day(score, actions, limit).at(-1);
    }
    assert.equal(score, expected);
  });
}
