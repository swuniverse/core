import type {
  CivilWarFrontDto,
  StarmapGalaxyFieldDto,
} from '@swuniverse/shared';
import { STARMAP_CELL_SIZE as size } from '../../lib/starmap-render';

type Field = Pick<StarmapGalaxyFieldDto, 'cx' | 'cy' | 'starSystemId'> & {
  fieldType: { key: string };
};
type Side = 'rebel' | 'empire' | 'contested';
interface Cell {
  x: number;
  y: number;
  side: Side;
  distance: number;
  influence: boolean;
}
const key = (x: number, y: number) => x + ':' + y;
const colors = {
  rebel: '#ff4660',
  empire: '#349aff',
  contested: '#ffc044',
};

// Only the intersection of the player's field and front responses may be drawn.
export function frontLayout(fields: Field[], candidates: CivilWarFrontDto[]) {
  const cells = new Map<string, Cell>();
  if (!candidates.length) return { targets: [], cells };
  const known = new Map<string, number | null>();
  for (const f of fields)
    if (f.fieldType.key !== 'UNKNOWN')
      known.set(key(f.cx, f.cy), f.starSystemId);
  const targets = candidates.filter(
    (t) => known.get(key(t.cx, t.cy)) === t.systemId,
  );
  for (const t of targets) {
    const side: Side =
      t.status === 'CONTESTED'
        ? 'contested'
        : t.status.startsWith('REBEL')
          ? 'rebel'
          : 'empire';
    const influence = t.status.endsWith('_INFLUENCE');
    const radius = side === 'contested' ? 2 : influence ? 3 : 4;
    for (let dx = -radius; dx <= radius; dx++)
      for (let dy = -radius; dy <= radius; dy++) {
        const distance = dx * dx + dy * dy;
        // Include grazing cells at the rounded edge, as in the map preview.
        if (distance > (radius + 0.18) ** 2) continue;
        const x = t.cx + dx,
          y = t.cy + dy,
          k = key(x, y);
        if (!known.has(k)) continue;
        const previous = cells.get(k);
        if (!previous || distance < previous.distance)
          cells.set(k, { x, y, side, distance, influence });
        else if (distance === previous.distance) {
          if (previous.side !== side) {
            previous.side = 'contested';
            previous.influence = false;
          } else if (!influence) previous.influence = false;
        }
      }
  }
  return { targets, cells };
}

// Batch edges by style. Adjacent allies share one thin line. Opposing
// outlines sit just inside their own cells so both colours remain visible.
export function borderPaths(cells: Map<string, Cell>) {
  const paths = new Map<
    string,
    { color: string; kind: 'inner' | 'solid' | 'dashed'; d: string }
  >();
  for (const cell of cells.values()) {
    const { x, y, side, influence } = cell;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const neighbor = cells.get(key(x + dx, y + dy));
      const inner = neighbor?.side === side;
      if (inner && (dx < 0 || dy < 0)) continue;
      const kind = inner ? 'inner' : influence ? 'dashed' : 'solid';
      const id = side + kind;
      const path = paths.get(id) ?? { color: colors[side], kind, d: '' };
      const offset = inner ? 0 : 1.5;
      const left = (x - 1) * size,
        top = (y - 1) * size;
      const startX = left + (dx > 0 ? size : 0) - dx * offset;
      const startY = top + (dy > 0 ? size : 0) - dy * offset;
      path.d += 'M' + startX + ' ' + startY + (dx ? 'v' : 'h') + size;
      paths.set(id, path);
    }
  }
  return [...paths.values()];
}
