import { STARMAP_CELL_SIZE } from '../../lib/starmap-render';

export type Camera = {
  viewX: number;
  viewY: number;
  scale: number;
  minScale: number;
};
type Point = { x: number; y: number };

export function zoomAt(
  camera: Camera,
  factor: number,
  anchor: Point,
  destination = anchor,
) {
  const scale = Math.max(camera.minScale, Math.min(30, camera.scale * factor));
  camera.viewX += anchor.x / camera.scale - destination.x / scale;
  camera.viewY += anchor.y / camera.scale - destination.y / scale;
  camera.scale = scale;
}

export function detailLevel(scale: number) {
  const size = scale * STARMAP_CELL_SIZE;
  if (scale >= 3) return 'system';
  if (size >= 36) return 'local';
  if (size >= 14) return 'sector';
  if (size >= 7) return 'region';
  return 'galaxy';
}

export function pinch(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!a || !b) return null;
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  return distance ? { distance, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
}
