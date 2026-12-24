export class MapError extends Error {}

// A blocked border keeps horizontal steps from wrapping to another row.
export function gridFor({ minx, miny, maxx, maxy }) {
  if (minx == null) throw new MapError('Ebene enthält keine Felder');
  const width = maxx - minx + 3,
    size = width * (maxy - miny + 3);
  if (size > 4000000)
    throw new MapError(
      'Routennetz zu groß (maximal 4 Millionen Rasterplätze inklusive Rand).',
    );
  const open = new Uint8Array(size);
  const index = ({ x, y }) =>
    x < minx || x > maxx || y < miny || y > maxy
      ? -1
      : (y - miny + 1) * width + x - minx + 1;
  const point = (i) => ({
    x: (i % width) + minx - 1,
    y: Math.floor(i / width) + miny - 1,
  });
  function distances(start) {
    const origin = index(start);
    if (!open[origin]) throw new MapError('Startfeld fehlt oder ist gesperrt');
    const d = new Int32Array(size).fill(-1),
      q = new Int32Array(size);
    let end = 1;
    q[0] = origin;
    d[origin] = 0;
    const steps = [1, -1, width, -width];
    for (let i = 0; i < end; i++) {
      const current = q[i];
      for (const step of steps) {
        const next = current + step;
        if (open[next] && d[next] === -1) {
          d[next] = d[current] + 1;
          q[end++] = next;
        }
      }
    }
    return d;
  }
  function route({ start, target, towing }) {
    const dest = index(target);
    if (!open[dest]) throw new MapError('Zielfeld fehlt oder ist gesperrt');
    const d = distances(start);
    if (d[dest] < 0) return { reachable: false };
    let i = dest,
      prev = 0;
    const stops = [];
    while (d[i] > 0) {
      const step = [prev, 1, -1, width, -width].find(
        (s) => d[i + s] === d[i] - 1,
      );
      if (step !== prev) stops.push(point(i));
      prev = step;
      i += step;
    }
    return {
      reachable: true,
      steps: d[dest],
      warpdrive: d[dest] * (towing ? 2 : 1),
      waypoints: stops.reverse(),
      scope:
        'Normalflug in einer Ebene. Ohne Sensor-, Gefahren-, Flotten- und Schiffsprüfung.',
    };
  }
  return { open, index, distances, route };
}

export function analyze(grid, rows, { rebel, empire, excludedSystemIds }) {
  const a = grid.distances(rebel),
    b = grid.distances(empire);
  const excluded = new Set(excludedSystemIds);
  const candidates = [],
    rejected = {};
  for (const r of rows) {
    const i = grid.index({ x: r.cx, y: r.cy });
    const reason = r.neutral_port
      ? 'port'
      : excluded.has(r.system_id)
        ? 'excluded'
        : !['CONTESTED', 'NEUTRAL'].includes(r.factionZone)
          ? 'zone'
          : a[i] < 0 || b[i] < 0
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
      rebel: a[i],
      empire: b[i],
      gap: Math.abs(a[i] - b[i]),
    });
  }
  candidates.sort(
    (x, y) =>
      x.gap - y.gap || x.rebel + x.empire - y.rebel - y.empire || x.id - y.id,
  );
  return {
    warning:
      'Normalflug ab zwei Referenzfeldern. Sonderregeln und Gefahren separat prüfen.',
    rejected,
    total: candidates.length,
    candidates: candidates.slice(0, 20),
  };
}
