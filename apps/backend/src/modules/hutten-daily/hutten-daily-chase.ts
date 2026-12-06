/** Reine Wegberechnung der Verfolger (Aufträge mit Jägern oder Piraten). */

export const CHASE_MAX_FIELDS = 9;

export interface GridPoint {
  x: number;
  y: number;
}

/** Wie viele Felder ein Schiff mit dieser Energie schafft, höchstens `max`. */
export function affordableFields(energy: number, costPerField: number, max = CHASE_MAX_FIELDS): number {
  if (costPerField <= 0) return max;
  return Math.max(0, Math.min(max, Math.floor(energy / costPerField)));
}

/**
 * Die Felder auf dem Weg von `from` zu `to`, Feld für Feld: erst waagerecht, dann senkrecht (wie die Flugbefehle des Spiels),
 * höchstens `maxFields` Stück. Das Startfeld gehört nicht dazu.
 */
export function pathTowards(from: GridPoint, to: GridPoint, maxFields: number): GridPoint[] {
  const path: GridPoint[] = [];
  let { x, y } = from;
  while (path.length < maxFields && (x !== to.x || y !== to.y)) {
    if (x !== to.x) x += Math.sign(to.x - x);
    else y += Math.sign(to.y - y);
    path.push({ x, y });
  }
  return path;
}

/** Die weiteste Stelle des Wegs, die noch begehbar ist (Index in `path`), oder -1. */
export function lastPassableIndex(passable: boolean[]): number {
  for (let i = passable.length - 1; i >= 0; i -= 1) if (passable[i]) return i;
  return -1;
}
