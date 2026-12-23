function distances(grid, start) {
  const queue = [start],
    result = new Map([[start, 0]]);
  for (const current of queue) {
    const { cx, cy } = current;
    for (const key of [
      `${cx + 1},${cy}`,
      `${cx - 1},${cy}`,
      `${cx},${cy + 1}`,
      `${cx},${cy - 1}`,
    ]) {
      const next = grid.get(key);
      if (next?.passable && !result.has(next)) {
        result.set(next, result.get(current) + 1);
        queue.push(next);
      }
    }
  }
  return result;
}

export function analyze(rows, { rebel, empire, excludedSystemIds }) {
  const grid = new Map(rows.map((r) => [`${r.cx},${r.cy}`, r]));
  function from({ x, y }, zone) {
    const start = grid.get(`${x},${y}`);
    if (!start?.passable || start.factionZone !== zone)
      throw Error('Startfeld prüfen: ' + zone);
    return distances(grid, start);
  }
  const a = from(rebel, 'REBEL'),
    b = from(empire, 'EMPIRE');
  const excluded = new Set(excludedSystemIds);
  const candidates = [];
  const rejected = {};
  for (const r of rows) {
    if (!r.system_id) continue;
    const reason = r.neutral_port
      ? 'port'
      : excluded.has(r.system_id)
        ? 'excluded'
        : !['CONTESTED', 'NEUTRAL'].includes(r.factionZone)
          ? 'zone'
          : !a.has(r) || !b.has(r)
            ? 'unreachable'
            : null;
    if (reason) {
      rejected[reason] = (rejected[reason] ?? 0) + 1;
      continue;
    }
    candidates.push({
      id: r.system_id,
      name: r.name,
      x: r.cx,
      y: r.cy,
      rebel: a.get(r),
      empire: b.get(r),
      gap: Math.abs(a.get(r) - b.get(r)),
    });
  }
  candidates.sort(
    (x, y) =>
      x.gap - y.gap || x.rebel + x.empire - y.rebel - y.empire || x.id - y.id,
  );
  return {
    warning:
      'Vorauswahl in orthogonalen Schritten. Schutzgebiete nur über Ausschlussliste. Flugregeln und Startgebiete gesondert prüfen.',
    rejected,
    total: candidates.length,
    candidates: candidates.slice(0, 20),
  };
}
