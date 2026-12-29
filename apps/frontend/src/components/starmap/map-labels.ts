import type { StarmapGalaxyFieldDto as Field } from '@swuniverse/shared';
import { STARMAP_CELL_SIZE } from '../../lib/starmap-render';
import { detailLevel, type Camera } from './camera';

export function indexMap(fields: Field[]) {
  const regions = new Map<number, Field>();
  const systems = new Map<number, Field>();
  const cells = new Map<string, Field>();

  for (const field of fields) {
    cells.set(`${field.cx},${field.cy}`, field);
    if (field.starSystem) systems.set(field.starSystem.id, field);

    const region = field.details?.region;
    if (region && !regions.has(region.id)) regions.set(region.id, field);
  }
  return { regions, systems, cells };
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  index: ReturnType<typeof indexMap>,
  camera: Camera,
  axis: number,
  width: number,
  height: number,
) {
  const level = detailLevel(camera.scale);
  if (level === 'system') return;
  const size = STARMAP_CELL_SIZE * camera.scale;
  const occupied: { x: number; y: number; width: number }[] = [];
  function label(field: Field, text: string, color: string) {
    const x = axis + (field.cx - 0.5) * size - camera.viewX * camera.scale;
    const y = axis + field.cy * size - camera.viewY * camera.scale + 8;
    if (x < axis || x > width || y < axis + 9 || y > height - 9) return;
    const w = Math.min(160, ctx.measureText(text).width + 10);
    if (
      x - w / 2 < axis ||
      x + w / 2 > width ||
      occupied.some(
        (box) =>
          Math.abs(y - box.y) < 18 && Math.abs(x - box.x) < (w + box.width) / 2,
      )
    )
      return;
    occupied.push({ x, y, width: w });
    ctx.fillStyle = 'rgba(4,10,24,.85)';
    ctx.fillRect(x - w / 2, y - 8, w, 16);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, w - 6);
  }
  ctx.font = '11px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (level === 'galaxy' || level === 'region') {
    for (const field of index.regions.values())
      label(field, field.details!.region!.name, '#facc75');
  }
  for (const field of index.systems.values()) {
    const system = field.starSystem!;
    if (
      level === 'galaxy' ||
      (level === 'region' && size < 10 && !system.isLandmark)
    )
      continue;
    label(
      field,
      level === 'local'
        ? `${system.name} · ${field.cx}|${field.cy}`
        : system.name,
      '#dbeafe',
    );
  }
}

export function drawAxes(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  axis: number,
  width: number,
  height: number,
  layer: { width: number; height: number },
) {
  const size = STARMAP_CELL_SIZE * camera.scale;
  const step = Math.ceil(32 / size);
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9eb6ce';
  function ticks(
    start: number,
    max: number,
    pixels: number,
    horizontal: boolean,
  ) {
    const first = Math.max(
      0,
      Math.floor(start / STARMAP_CELL_SIZE / step) * step,
    );
    for (let i = first; i < max; i += step) {
      const pos = axis + (i + 0.5) * size - start * camera.scale;
      if (pos > pixels) break;
      if (pos >= axis)
        ctx.fillText(
          String(i + 1),
          horizontal ? pos : axis / 2,
          horizontal ? axis / 2 : pos,
        );
    }
  }
  ticks(camera.viewX, layer.width, width, true);
  ticks(camera.viewY, layer.height, height, false);
}

export function drawTarget(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
) {
  ctx.strokeStyle = '#ffcb73';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, size, size);
  const arm = Math.min(12, size * 0.35);
  ctx.fillStyle = '#ffe0a2';
  ctx.shadowColor = '#ffb748';
  ctx.shadowBlur = 6;
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const left = dx === 1 ? x - 2 : x + size + 2;
      const top = dy === 1 ? y - 2 : y + size + 2;
      ctx.fillRect(left, top, arm * dx, 2 * dy);
      ctx.fillRect(left, top, 2 * dx, arm * dy);
    }
  }
  ctx.shadowBlur = 0;
}
