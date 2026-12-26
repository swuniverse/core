import type { StarmapInfluenceAreaDto } from '@swuniverse/shared';
import { STARMAP_CELL_SIZE as size } from '../../lib/starmap-render';

export interface TerritoryCell {
  x: number;
  y: number;
  color: string;
  /** Outer borders as [x1, y1, x2, y2] in map pixels. */
  edges: Array<readonly [number, number, number, number]>;
}

/** The strongest owner of each field; edges only where the owner changes. */
export function territoryCells(
  influence: StarmapInfluenceAreaDto[],
  isKnown: (cx: number, cy: number) => boolean = () => true,
): TerritoryCell[] {
  const strongest = new Map<string, StarmapInfluenceAreaDto>();
  for (const area of influence) {
    const key = `${area.cx}:${area.cy}`;
    if (!isKnown(area.cx, area.cy) || (strongest.get(key)?.strength ?? -Infinity) >= area.strength) continue;
    strongest.set(key, area);
  }
  return [...strongest.values()].map((area) => {
    const x = (area.cx - 1) * size;
    const y = (area.cy - 1) * size;
    const edges = ([
      [-1, 0, [x, y, x, y + size]],
      [1, 0, [x + size, y, x + size, y + size]],
      [0, -1, [x, y, x + size, y]],
      [0, 1, [x, y + size, x + size, y + size]],
    ] as const).flatMap(([dx, dy, edge]) => {
      const neighbor = strongest.get(`${area.cx + dx}:${area.cy + dy}`);
      return neighbor?.sourceType === area.sourceType && neighbor.sourceId === area.sourceId ? [] : [edge];
    });
    return { x, y, color: area.color, edges };
  });
}
