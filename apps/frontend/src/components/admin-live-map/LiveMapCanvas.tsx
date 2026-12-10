import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AdminLiveMapDto, StarmapGalaxyFieldDto } from '@swuniverse/shared';
import {
  CONTACT_COLOR,
  MOVE_ANIMATION_MS,
  SELECTED_COLOR,
  animatedPosition,
  directionOffset,
  fieldKey,
  hashColor,
  selectedCourse,
  signatureColor,
  stormClusters,
  stormVector,
  traceDirection,
  type ContactAnimation,
  type LiveMapFilter,
  type LiveMapIndex,
  type LiveMapView,
  type SignatureColorMode,
} from '../../lib/admin-live-map';
import { anomalyImage, systemTypeImage } from '../../lib/assets';
import { terrainAppearance } from '../../lib/map-terrain';
import { fitScale } from '../../lib/map-zoom';
import { FieldTooltip, hasFieldContent } from './LiveMapEntities';

export const CELL = 16;
const MIN_SCALE = 0.1;
/** STU `updateScaleBounds`: at least 8, or 80 × the fit scale on huge layers. */
const MAX_SCALE_FLOOR = 8;
const TRACE_SLOTS = [
  [0, 0], [-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18],
  [0, -0.28], [0.28, 0], [0, 0.28], [-0.28, 0],
] as const;
const ANOMALY_SLOTS = [[0, 0], [-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] as const;

export interface LiveMapCursor {
  cx: number;
  cy: number;
  zoom: number;
}

interface Props {
  layer: { id: number; width: number; height: number };
  fields: StarmapGalaxyFieldDto[];
  /** Bumped by "Basisgrafik neu laden". */
  baseVersion: number;
  data: AdminLiveMapDto | null;
  index: LiveMapIndex | null;
  view: LiveMapView;
  colorMode: SignatureColorMode;
  maxSignatureAge: number;
  filter: LiveMapFilter;
  selectedShipId: number | null;
  /** Bumped to centre on the selected ship at once (STU `selectShip(…, true)`). */
  centerRequest: number;
  selectedField: { cx: number; cy: number } | null;
  follow: boolean;
  onSelectField: (cx: number, cy: number) => void;
  onCursor: (cursor: LiveMapCursor) => void;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string): Promise<HTMLImageElement | null> {
  let cached = imageCache.get(url);
  if (!cached) {
    cached = new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = url;
    });
    imageCache.set(url, cached);
  }
  return cached;
}

/** STU-style base graphic: every field tile rendered once into an offscreen canvas. */
async function renderBase(
  layer: Props['layer'],
  fields: StarmapGalaxyFieldDto[],
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = layer.width * CELL;
  canvas.height = layer.height * CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#050608';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await Promise.all(
    fields.map(async (field) => {
      const x = (field.cx - 1) * CELL;
      const y = (field.cy - 1) * CELL;
      const appearance = terrainAppearance(field.fieldType, field.cx, field.cy);
      const [tile, nebula, system] = await Promise.all([
        appearance.image ? loadImage(appearance.image) : null,
        field.nebulaTexture ? loadImage(field.nebulaTexture) : null,
        field.systemTypeId ? loadImage(systemTypeImage(field.systemTypeId)) : null,
      ]);
      ctx.save();
      if (tile) {
        ctx.globalAlpha = appearance.alpha;
        ctx.filter = appearance.filter;
        ctx.drawImage(tile, x, y, CELL, CELL);
      }
      ctx.restore();
      if (nebula) ctx.drawImage(nebula, x, y, CELL, CELL);
      if (system) ctx.drawImage(system, x - CELL * 0.2, y - CELL * 0.2, CELL * 1.4, CELL * 1.4);
    }),
  );
  return canvas;
}

function arrowHead(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, size: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - Math.cos(angle - Math.PI / 6) * size, to.y - Math.sin(angle - Math.PI / 6) * size);
  ctx.lineTo(to.x - Math.cos(angle + Math.PI / 6) * size, to.y - Math.sin(angle + Math.PI / 6) * size);
  ctx.closePath();
  ctx.fill();
}

const center = (cx: number, cy: number) => ({ x: (cx - 0.5) * CELL, y: (cy - 0.5) * CELL });

export function LiveMapCanvas(props: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const viewRef = useRef({ x: 0, y: 0, scale: 1, fitted: false });
  const pointerRef = useRef({ down: false, moved: false, startX: 0, startY: 0, viewX: 0, viewY: 0, mouseX: 0, mouseY: 0, hover: null as { cx: number; cy: number } | null });
  const frameRef = useRef(0);
  const anomalyImages = useRef(new Map<string, HTMLImageElement>()).current;
  /** World position per contact, gliding to the new field after each poll (STU `mergeSpacecrafts`). */
  const animationsRef = useRef(new Map<number, ContactAnimation>());
  const shipPoint = (id: number, now: number) => {
    const animation = animationsRef.current.get(id);
    return animation ? animatedPosition(animation, now) : null;
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const p = propsRef.current;
    const v = viewRef.current;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    if (p.follow) followSelected(false);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, width, height);
    if (!baseRef.current) return;
    ctx.save();
    ctx.translate(-v.x * v.scale, -v.y * v.scale);
    ctx.scale(v.scale, v.scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(baseRef.current, 0, 0);
    const px = 1 / v.scale;

    if (p.view.territory || p.view.impassable) {
      for (const field of p.fields) {
        const x = (field.cx - 1) * CELL;
        const y = (field.cy - 1) * CELL;
        const owner = field.details?.territoryOwner;
        if (p.view.territory && owner) {
          const color = hashColor(owner.allianceId ?? owner.playerId);
          ctx.globalAlpha = 0.24;
          ctx.fillStyle = color;
          ctx.fillRect(x, y, CELL, CELL);
          ctx.globalAlpha = 0.82;
          ctx.strokeStyle = color;
          ctx.lineWidth = px;
          ctx.strokeRect(x + px / 2, y + px / 2, CELL - px, CELL - px);
        }
        if (p.view.impassable && field.details?.isImpassable) {
          ctx.globalAlpha = 0.34;
          ctx.fillStyle = '#ff2266';
          ctx.fillRect(x, y, CELL, CELL);
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = '#ff2266';
          ctx.lineWidth = 1.6 * px;
          ctx.beginPath();
          ctx.moveTo(x + 3 * px, y + 3 * px);
          ctx.lineTo(x + CELL - 3 * px, y + CELL - 3 * px);
          ctx.moveTo(x + CELL - 3 * px, y + 3 * px);
          ctx.lineTo(x + 3 * px, y + CELL - 3 * px);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    if (v.scale > 0.8) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = px;
      ctx.beginPath();
      for (let x = 0; x <= p.layer.width; x++) {
        ctx.moveTo(x * CELL, 0);
        ctx.lineTo(x * CELL, p.layer.height * CELL);
      }
      for (let y = 0; y <= p.layer.height; y++) {
        ctx.moveTo(0, y * CELL);
        ctx.lineTo(p.layer.width * CELL, y * CELL);
      }
      ctx.stroke();
    }

    const data = p.data;
    const index = p.index;
    if (data && index) {
      if (p.view.anomalies) {
        for (const entry of index.fields.values()) {
          entry.anomalies.forEach((anomaly, slot) => {
            const [ox, oy] = ANOMALY_SLOTS[slot % ANOMALY_SLOTS.length];
            const c = center(anomaly.cx, anomaly.cy);
            const size = CELL * 0.78;
            const image = anomalyImages.get(anomaly.type);
            ctx.globalAlpha = 0.86;
            if (image) {
              ctx.drawImage(image, c.x - size / 2 + ox * CELL, c.y - size / 2 + oy * CELL, size, size);
            } else {
              ctx.fillStyle = anomaly.type === 'ION_STORM' ? 'rgba(91,202,255,0.76)' : 'rgba(214,140,255,0.72)';
              ctx.strokeStyle = 'rgba(255,255,255,0.82)';
              ctx.lineWidth = 1.4 * px;
              ctx.beginPath();
              ctx.arc(c.x + ox * CELL, c.y + oy * CELL, size * 0.32, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          });
        }
        ctx.globalAlpha = 1;
      }
      if (p.view.stormMovement) {
        for (const cluster of stormClusters(data.anomalies)) {
          const vector = stormVector(cluster.movement);
          if (vector.x === 0 && vector.y === 0) continue;
          const start = { x: cluster.centerX * CELL, y: cluster.centerY * CELL };
          const end = { x: start.x + vector.x * CELL, y: start.y + vector.y * CELL };
          ctx.save();
          ctx.globalAlpha = 0.94;
          ctx.strokeStyle = ctx.fillStyle = cluster.movement.movementType === 'VARIABLE' ? '#ff7adf' : '#76d9ff';
          ctx.lineWidth = Math.max(2.6 * px, CELL * 0.055);
          ctx.lineCap = 'round';
          ctx.shadowColor = 'rgba(0,0,0,0.88)';
          ctx.shadowBlur = 5 * px;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
          arrowHead(ctx, start, end, Math.max(12 * px, CELL * 0.22));
          ctx.restore();
        }
      }
      if (p.view.signatures && p.selectedShipId !== null) {
        const ship = data.spacecraft.find((s) => s.id === p.selectedShipId) ?? null;
        const course = selectedCourse(
          [...data.flightSignatures, ...data.selectedShipSignatures],
          p.selectedShipId,
          ship,
          p.filter,
          data.generatedAt,
        );
        const shipNow = shipPoint(p.selectedShipId, performance.now());
        ctx.save();
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = ctx.fillStyle = SELECTED_COLOR;
        ctx.lineWidth = 2.4 * px;
        ctx.lineCap = 'round';
        for (let i = 1; i < course.length; i++) {
          const from = course[i - 1];
          const to = course[i];
          if (Math.abs(to.cx - from.cx) + Math.abs(to.cy - from.cy) !== 1) continue;
          const a = center(from.cx, from.cy);
          // The last step ends where the gliding contact currently is.
          const b = i === course.length - 1 && ship && shipNow ? shipNow : center(to.cx, to.cy);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          arrowHead(ctx, a, b, 7 * px);
        }
        ctx.restore();
      }
      if (p.view.spacecraft) {
        for (const entry of index.fields.values()) {
          if (entry.spacecraft.length === 0) continue;
          const c = center(entry.cx, entry.cy);
          const hidden = entry.spacecraft.some((s) => s.cloaked || s.rpgHidden);
          const color = hidden ? '#d98cff' : CONTACT_COLOR;
          if (p.view.counts && v.scale >= 0.24) {
            const radius = Math.max(10 * px, CELL * 0.28);
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = 'rgba(8,10,14,0.78)';
            ctx.beginPath();
            ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.6 * px;
            ctx.stroke();
            ctx.font = `bold ${18 * px}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0,0,0,0.9)';
            ctx.lineWidth = 3 * px;
            ctx.strokeText(String(entry.spacecraft.length), c.x, c.y + 0.5 * px);
            ctx.fillStyle = color;
            ctx.fillText(String(entry.spacecraft.length), c.x, c.y + 0.5 * px);
          } else {
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(c.x, c.y, Math.max(3 * px, CELL * 0.18), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
      if (p.view.signatures) {
        const now = data.generatedAt;
        for (const item of index.signatures) {
          const selected = item.spacecraftId === p.selectedShipId;
          const c = center(item.cx, item.cy);
          const ratio = Math.min(1, Math.max(0, (now - item.time) / 1000 / 172800));
          const direction = directionOffset(traceDirection(item));
          const length = Math.max(13 * px, CELL * 0.45) * 0.42;
          const [ox, oy] = TRACE_SLOTS[item.slot % TRACE_SLOTS.length];
          const start = { x: c.x + ox * CELL - direction.x * length, y: c.y + oy * CELL - direction.y * length };
          const end = { x: c.x + ox * CELL + direction.x * length, y: c.y + oy * CELL + direction.y * length };
          ctx.globalAlpha = selected ? 0.95 : (1 - ratio) * (item.cloaked ? 0.42 : 0.72);
          ctx.strokeStyle = ctx.fillStyle = selected
            ? SELECTED_COLOR
            : signatureColor(p.colorMode, item, {
                now,
                maxSignatureAge: p.maxSignatureAge,
                fieldHeat: index.fields.get(fieldKey(item.cx, item.cy))?.signatures.length ?? 1,
                maxHeat: index.maxSignatureHeat,
              });
          ctx.lineWidth = (selected ? 2.4 : 1.9) * px;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
          arrowHead(ctx, start, end, Math.max(6 * px, 3));
        }
        ctx.globalAlpha = 1;
      }
    }
    if (p.selectedField) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * px;
      ctx.strokeRect((p.selectedField.cx - 1) * CELL, (p.selectedField.cy - 1) * CELL, CELL, CELL);
    }
    ctx.restore();
    const now = performance.now();
    const animating = [...animationsRef.current.values()].some((a) => now - a.started < MOVE_ANIMATION_MS);
    if (animating || (p.follow && p.selectedShipId !== null)) frameRef.current = requestAnimationFrame(draw);
  }, []);

  const requestDraw = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(draw);
  }, [draw]);

  /** Zooming out stops once the whole layer fits the canvas (STU `updateScaleBounds`). */
  const minScale = () => {
    const canvas = canvasRef.current;
    const layer = propsRef.current.layer;
    const fit = canvas
      ? fitScale({ width: canvas.clientWidth, height: canvas.clientHeight }, { width: layer.width * CELL, height: layer.height * CELL })
      : null;
    return fit ?? MIN_SCALE;
  };
  const maxScale = () => Math.max(MAX_SCALE_FLOOR, minScale() * 80);

  const clampView = () => {
    const canvas = canvasRef.current;
    const v = viewRef.current;
    const p = propsRef.current;
    if (!canvas) return;
    v.scale = Math.max(v.scale, minScale());
    const visibleW = canvas.clientWidth / v.scale;
    const visibleH = canvas.clientHeight / v.scale;
    const mapW = p.layer.width * CELL;
    const mapH = p.layer.height * CELL;
    v.x = visibleW >= mapW ? (mapW - visibleW) / 2 : Math.min(Math.max(v.x, 0), mapW - visibleW);
    v.y = visibleH >= mapH ? (mapH - visibleH) / 2 : Math.min(Math.max(v.y, 0), mapH - visibleH);
  };

  function followSelected(snap: boolean) {
    const p = propsRef.current;
    const canvas = canvasRef.current;
    if (!canvas || p.selectedShipId === null || !p.data) return;
    const ship = p.data.spacecraft.find((s) => s.id === p.selectedShipId);
    const trace = ship
      ? null
      : [...p.data.selectedShipSignatures, ...p.data.flightSignatures]
          .filter((s) => s.spacecraftId === p.selectedShipId)
          .sort((a, b) => b.time - a.time)[0];
    const target = ship ?? trace;
    if (!target) return;
    const v = viewRef.current;
    const c = (ship && shipPoint(ship.id, performance.now())) || center(target.cx, target.cy);
    const tx = c.x - canvas.clientWidth / v.scale / 2;
    const ty = c.y - canvas.clientHeight / v.scale / 2;
    v.x = snap ? tx : v.x + (tx - v.x) * 0.12;
    v.y = snap ? ty : v.y + (ty - v.y) * 0.12;
    clampView();
  }

  // Anomaly icons, loaded once per type.
  useEffect(() => {
    for (const type of new Set(props.data?.anomalies.map((a) => a.type) ?? [])) {
      if (anomalyImages.has(type)) continue;
      void loadImage(anomalyImage(type)).then((image) => {
        if (image) {
          anomalyImages.set(type, image);
          requestDraw();
        }
      });
    }
  }, [props.data, anomalyImages, requestDraw]);

  // Base graphic per layer and reload.
  useEffect(() => {
    let cancelled = false;
    baseRef.current = null;
    requestDraw();
    void renderBase(props.layer, props.fields).then((base) => {
      if (cancelled) return;
      baseRef.current = base;
      const canvas = canvasRef.current;
      const v = viewRef.current;
      if (canvas && !v.fitted) {
        // STU `loadMapImage`: start at 100 % (or the fit scale), centred.
        v.scale = Math.max(minScale(), 1);
        v.x = (base.width - canvas.clientWidth / v.scale) / 2;
        v.y = (base.height - canvas.clientHeight / v.scale) / 2;
        v.fitted = true;
        clampView();
      }
      requestDraw();
    });
    return () => {
      cancelled = true;
    };
  }, [props.layer.id, props.fields, props.baseVersion, requestDraw]);

  useEffect(() => {
    viewRef.current.fitted = false;
  }, [props.layer.id]);

  useEffect(() => {
    if (props.follow) followSelected(true);
  }, [props.follow, props.selectedShipId]);

  useEffect(() => {
    if (props.centerRequest > 0) followSelected(true);
    requestDraw();
  }, [props.centerRequest]);

  // New contact positions glide from where each contact is drawn right now.
  useEffect(() => {
    const now = performance.now();
    const next = new Map<number, ContactAnimation>();
    for (const ship of props.data?.spacecraft ?? []) {
      const target = center(ship.cx, ship.cy);
      const from = shipPoint(ship.id, now) ?? target;
      next.set(ship.id, { fromX: from.x, fromY: from.y, toX: target.x, toY: target.y, started: now });
    }
    animationsRef.current = next;
  }, [props.data]);

  useEffect(() => {
    requestDraw();
  }, [requestDraw, props.data, props.index, props.view, props.colorMode, props.maxSignatureAge, props.selectedShipId, props.selectedField, props.follow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      clampView();
      requestDraw();
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameRef.current);
    };
  }, [requestDraw]);

  const cellAt = (screenX: number, screenY: number) => {
    const v = viewRef.current;
    const p = propsRef.current;
    const cx = Math.floor((v.x + screenX / v.scale) / CELL) + 1;
    const cy = Math.floor((v.y + screenY / v.scale) / CELL) + 1;
    return cx >= 1 && cy >= 1 && cx <= p.layer.width && cy <= p.layer.height ? { cx, cy } : null;
  };

  const [hoverCell, setHoverCell] = useState<{ cx: number; cy: number } | null>(null);
  const positionTooltip = () => {
    const tooltip = tooltipRef.current;
    const wrap = wrapRef.current;
    const pointer = pointerRef.current;
    if (!tooltip || !wrap) return;
    // STU `positionTooltip`: flip to the other side of the cursor near the edges.
    const padding = 8;
    let left = pointer.mouseX + 14;
    let top = pointer.mouseY + 14;
    if (left + tooltip.offsetWidth + padding > wrap.clientWidth) left = pointer.mouseX - tooltip.offsetWidth - 14;
    if (top + tooltip.offsetHeight + padding > wrap.clientHeight) top = pointer.mouseY - tooltip.offsetHeight - 14;
    tooltip.style.left = `${Math.max(padding, left)}px`;
    tooltip.style.top = `${Math.max(padding, top)}px`;
  };
  useLayoutEffect(positionTooltip, [hoverCell]);

  const updateTooltip = () => {
    const pointer = pointerRef.current;
    const next = pointer.down ? null : pointer.hover;
    setHoverCell((current) =>
      current?.cx === next?.cx && current?.cy === next?.cy ? current : next,
    );
    positionTooltip();
  };

  const showTooltip =
    hoverCell !== null && props.index !== null && hasFieldContent(hoverCell, props.index, props.fields, props.view);

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden rounded border border-swu-border bg-[#050608]">
      <canvas
        ref={canvasRef}
        data-testid="live-map-canvas"
        className="block h-full w-full cursor-crosshair touch-none"
        onWheel={(e) => {
          const v = viewRef.current;
          const rect = e.currentTarget.getBoundingClientRect();
          const sx = e.clientX - rect.left;
          const sy = e.clientY - rect.top;
          const worldX = v.x + sx / v.scale;
          const worldY = v.y + sy / v.scale;
          v.scale = Math.min(maxScale(), Math.max(minScale(), v.scale * (e.deltaY < 0 ? 1.18 : 0.85)));
          v.x = worldX - sx / v.scale;
          v.y = worldY - sy / v.scale;
          clampView();
          const cell = cellAt(sx, sy);
          if (cell) props.onCursor({ ...cell, zoom: v.scale });
          requestDraw();
        }}
        onPointerDown={(e) => {
          const pointer = pointerRef.current;
          pointer.down = true;
          pointer.moved = false;
          pointer.startX = e.clientX;
          pointer.startY = e.clientY;
          pointer.viewX = viewRef.current.x;
          pointer.viewY = viewRef.current.y;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateTooltip();
        }}
        onPointerMove={(e) => {
          const pointer = pointerRef.current;
          const rect = e.currentTarget.getBoundingClientRect();
          pointer.mouseX = e.clientX - rect.left;
          pointer.mouseY = e.clientY - rect.top;
          if (pointer.down) {
            const dx = e.clientX - pointer.startX;
            const dy = e.clientY - pointer.startY;
            if (Math.abs(dx) + Math.abs(dy) > 3) pointer.moved = true;
            const v = viewRef.current;
            v.x = pointer.viewX - dx / v.scale;
            v.y = pointer.viewY - dy / v.scale;
            clampView();
            requestDraw();
          }
          pointer.hover = cellAt(pointer.mouseX, pointer.mouseY);
          if (pointer.hover) props.onCursor({ ...pointer.hover, zoom: viewRef.current.scale });
          updateTooltip();
        }}
        onPointerUp={(e) => {
          const pointer = pointerRef.current;
          pointer.down = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
          if (!pointer.moved) {
            const rect = e.currentTarget.getBoundingClientRect();
            const cell = cellAt(e.clientX - rect.left, e.clientY - rect.top);
            if (cell) props.onSelectField(cell.cx, cell.cy);
          }
          updateTooltip();
        }}
        onPointerLeave={() => {
          pointerRef.current.hover = null;
          updateTooltip();
        }}
      />
      <div
        ref={tooltipRef}
        hidden={!showTooltip}
        className="pointer-events-none absolute z-20 max-w-sm rounded border border-swu-border bg-black/95 px-2 py-1 text-[11px] text-swu-primary"
      >
        {showTooltip && hoverCell && props.index && (
          <FieldTooltip
            cell={hoverCell}
            index={props.index}
            fields={props.fields}
            view={props.view}
            now={props.data?.generatedAt ?? Date.now()}
          />
        )}
      </div>
    </div>
  );
}
