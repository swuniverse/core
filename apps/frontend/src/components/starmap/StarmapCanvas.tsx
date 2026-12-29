import { drawTarget, drawAxes, drawLabels, indexMap } from './map-labels';
import { detailLevel, pinch, zoomAt } from './camera';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  forwardRef,
  useState,
  type ReactNode,
} from 'react';
import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type {
  StarmapContactDto,
  StarmapGalaxyFieldDto,
  StarmapInfluenceAreaDto,
  StarmapLayerDto,
  StarmapSystemGridDto,
  StarmapSystemListItemDto,
} from '@swuniverse/shared';
import {
  buildNebulaCloudIndex,
  isNebulaCloudSpace,
  isSwuClassId,
} from '@swuniverse/shared';
import {
  planetThumbnail,
  SWU_TEST_PLANET_EMOJI,
  starTileImage,
  starWarsMarkerImage,
  systemTypeImage,
} from '../../lib/assets';
import { fitScale } from '../../lib/map-zoom';
import {
  buildStarTileLayers,
  canLoadInlineSystem,
  getInlineSystemPlacement,
  getStarTileIdAt,
  STARMAP_CELL_SIZE,
} from '../../lib/starmap-render';
import { territoryCells } from './territory';
import { terrainAppearance } from '../../lib/map-terrain';
import { featherNebulaSprite, loadTerrainTexture } from '../../lib/map-terrain-pixi';
import { getNebulaCloudPixiTexture } from '../../lib/nebula-cloud-pixi';
import { fieldTooltipLines, TRADE_POST_COLOR } from '../../lib/starmap-field-info';
import { t } from '../../lib/i18n';

const CELL_SIZE = STARMAP_CELL_SIZE;
const MIN_SCALE = 0.08;

const MAX_SCALE = 30;
const AXIS_SIZE = 34;

export interface StarmapCanvasHandle {
  centerAt: (cx: number, cy: number, fitSystem?: boolean) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: (fields?: StarmapGalaxyFieldDto[]) => void;
  openSystem: () => void;
}

export interface ColonizationTargetHint {
  celestialObjectId: number;
  canColonize: boolean;
  reasons: string[];
}

interface StarmapCanvasProps {
  revision?: number;
  layer: Pick<StarmapLayerDto, 'id' | 'name' | 'width' | 'height' | 'sectorSize'>;
  fields: StarmapGalaxyFieldDto[];
  selectedSystem: StarmapSystemListItemDto | null;
  openedSystemIds: number[];
  systemGrids: Map<number, StarmapSystemGridDto>;
  onSelectSystem: (system: StarmapSystemListItemDto) => void;
  onOpenSystem: (
    system: StarmapSystemListItemDto,
    options?: { select?: boolean },
  ) => Promise<StarmapSystemGridDto | null>;
  onFieldHover?: (field: StarmapGalaxyFieldDto | null) => void;
  onFieldClick?: (field: StarmapGalaxyFieldDto | null) => void;
  selectedField?: StarmapGalaxyFieldDto | null;
  focusField?: { cx: number; cy: number } | null;
  selectedSector?: { x: number; y: number } | null;
  showGrid?: boolean;
  showTerritory?: boolean;
  influence?: StarmapInfluenceAreaDto[];
  contacts?: StarmapContactDto[];
  showImpassable?: boolean;
  showFieldEffects?: boolean;
  showSensorCoverage?: boolean;
  colonizationHints?: Record<number, ColonizationTargetHint>;
  /**
   * DOM content positioned in world pixels (cell size {@link STARMAP_CELL_SIZE}).
   * It follows pan and zoom; `--starmap-inverse-scale` keeps markers readable.
   */
  worldOverlay?: ReactNode;
  /** Reports whether the zoom level currently shows the opened system grids. */
  onInlineSystemsVisibleChange?: (visible: boolean) => void;
}

const FIELD_TYPE_COLORS: Record<string, number> = {
  UNKNOWN: 0x000000,
  EMPTY_SPACE: 0x0a0a1a,
  DEEP_SPACE: 0x0f0f2a,
  NEBULA: 0x1a2e1a,
  BLOCKED: 0x2a0a0a,
};

const isStarClass = (classId: number) => classId >= 9001 && classId <= 9005;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const StarmapCanvas = forwardRef<StarmapCanvasHandle, StarmapCanvasProps>(
  function StarmapCanvas(
    {
      layer,
      revision,
      fields,
      selectedSystem,
      systemGrids,
      openedSystemIds,
      onSelectSystem,
      onOpenSystem,
      onFieldHover,
      onFieldClick,
      selectedField,
      focusField,
      selectedSector,
      showGrid = true,
      showTerritory = false,
      influence = [],
      contacts = [],
      showImpassable = false,
      showFieldEffects = false,
      showSensorCoverage = false,
      worldOverlay,
      onInlineSystemsVisibleChange,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewport = useRef<SVGRectElement>(null);
    const [mini, setMini] = useState(() => !window.matchMedia?.('(max-width: 640px)').matches);
    const knownPath = useMemo(() => fields.map(f => `M${f.cx-1} ${f.cy-1}h1v1h-1Z`).join(''), [fields]);
    const [cell, setCell] = useState<{systemId: number; sx: number; sy: number} | null>(null);
    const cellRef = useRef(cell);
    const overlayRef = useRef<HTMLCanvasElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);
    const worldOverlayRef = useRef<HTMLDivElement>(null);
    const appRef = useRef<Application | null>(null);
    const fieldLayerRef = useRef<Container | null>(null);
    const galaxyRef = useRef<Container | null>(null);
    const localGrids = useRef(new Set<Graphics>());
    const gridRef = useRef<Graphics | null>(null);
    const sectorRef = useRef<Graphics | null>(null);
    const mapOverlaysRef = useRef<Graphics | null>(null);
    const inlineSystemsRef = useRef<Container | null>(null);
    const [ready, setReady] = useState(false);
    const [loadingTerrain, setLoadingTerrain] = useState(true);
    const focusFieldRef = useRef(focusField);
    const stateRef = useRef({
      viewX: 0,
      viewY: 0,
      scale: 1,
      /** Zooming out stops once the whole layer fits (STU); set by `updateView`. */
      minScale: MIN_SCALE,
      dragging: false,
      dragMoved: false,
      dragStartX: 0,
      dragStartY: 0,
      dragViewX: 0,
      dragViewY: 0,
      mouseX: 0,
      mouseY: 0,
      hoveredField: null as StarmapGalaxyFieldDto | null,
    });
    const index = useMemo(() => indexMap(fields), [fields]);
    const indexRef = useRef(index);
    const selectedSystemRef = useRef(selectedSystem);
    const systemGridsRef = useRef(systemGrids);
    const openedSystemIdsRef = useRef(openedSystemIds);
    const onOpenSystemRef = useRef(onOpenSystem);
    const onSelectSystemRef = useRef(onSelectSystem);
    const onFieldHoverRef = useRef(onFieldHover);
    const onFieldClickRef = useRef(onFieldClick);
    const selectedFieldRef = useRef(selectedField);
    const selectedSectorRef = useRef(selectedSector);
    const showGridRef = useRef(showGrid);
    const onInlineSystemsVisibleChangeRef = useRef(onInlineSystemsVisibleChange);
    const inlineSystemsVisibleRef = useRef<boolean | null>(null);
    // Systems whose grid was already requested while zoomed in (also failed ones: unexplored systems answer 404).
    const requestedSystemIdsRef = useRef<Set<number>>(new Set());

    const nebulaCloudIndex = useMemo(
      () => buildNebulaCloudIndex(fields.flatMap((field) => (
        field.fieldType.key !== 'UNKNOWN' &&
        field.fieldType.category === 'nebula' &&
        field.nebulaVisual
          ? [{ x: field.cx, y: field.cy, visual: field.nebulaVisual }]
          : []
      ))),
      [fields],
    );

    useEffect(() => { indexRef.current = index; }, [index]);
    useEffect(() => { requestedSystemIdsRef.current = new Set(); }, [layer, revision]);
    useEffect(() => { focusFieldRef.current = focusField; }, [focusField]);
    useEffect(() => { selectedSystemRef.current = selectedSystem; }, [selectedSystem]);
    useEffect(() => { systemGridsRef.current = systemGrids; }, [systemGrids]);
    useEffect(() => { openedSystemIdsRef.current = openedSystemIds; }, [openedSystemIds]);
    useEffect(() => { onOpenSystemRef.current = onOpenSystem; }, [onOpenSystem]);
    useEffect(() => { onSelectSystemRef.current = onSelectSystem; }, [onSelectSystem]);
    useEffect(() => { onFieldHoverRef.current = onFieldHover; }, [onFieldHover]);
    useEffect(() => { onFieldClickRef.current = onFieldClick; }, [onFieldClick]);
    useEffect(() => { selectedFieldRef.current = selectedField; }, [selectedField]);
    useEffect(() => { selectedSectorRef.current = selectedSector; }, [selectedSector]);
    useEffect(() => {
      showGridRef.current = showGrid;
      for (const grid of localGrids.current) grid.visible = showGrid;
    }, [showGrid]);
    useEffect(() => { onInlineSystemsVisibleChangeRef.current = onInlineSystemsVisibleChange; }, [onInlineSystemsVisibleChange]);

    const getFieldAt = useCallback((worldX: number, worldY: number) => {
      const cx = Math.floor(worldX / CELL_SIZE) + 1;
      const cy = Math.floor(worldY / CELL_SIZE) + 1;
      return indexRef.current.cells.get(`${cx},${cy}`) ?? null;
    }, []);

    const drawOverlay = useCallback(() => {
      const canvas = overlayRef.current;
      if (!canvas) return;
      const context = canvas.getContext('2d');
      if (!context) return;
      const state = stateRef.current;
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      context.fillStyle = 'rgba(4, 17, 29, 0.97)';
      context.fillRect(0, 0, width, AXIS_SIZE);
      context.fillRect(0, AXIS_SIZE, AXIS_SIZE, height - AXIS_SIZE);
      drawAxes(context, state, AXIS_SIZE, width, height, layer);
      drawLabels(context, indexRef.current, state, AXIS_SIZE, width, height);
      const field = selectedFieldRef.current;
      if (field) {
        const left = AXIS_SIZE + ((field.cx - 1) * CELL_SIZE - state.viewX) * state.scale;
        const top = AXIS_SIZE + ((field.cy - 1) * CELL_SIZE - state.viewY) * state.scale;
        const system = field.starSystem;
        const data = system && systemGridsRef.current.get(system.id);
        const local = cellRef.current;
        if (system && data && detailLevel(state.scale) === 'system') {
          const placement = getInlineSystemPlacement(data, system);
          const d = placement.fieldPixelSize * state.scale;
          const x = left + (placement.grid.x - placement.frame.x) * state.scale;
          const y = top + (placement.grid.y - placement.frame.y) * state.scale;
          if (d >= 16) {
            context.font = '11px monospace';
            context.fillStyle = '#a0cee3';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            for (let i=1;i<=data.system.maxX;i++) context.fillText(String(i),x+(i-.5)*d,y-d/2);
            for (let i=1;i<=data.system.maxY;i++) context.fillText(String(i),x-d/2,y+(i-.5)*d);
          }
          if (local?.systemId === system.id) drawTarget(context,x+(local.sx-1)*d,y+(local.sy-1)*d,d);
        } else drawTarget(context, left, top, CELL_SIZE * state.scale);
      }
      const sector = selectedSectorRef.current;
      if (sector) {
        const size = layer.sectorSize * CELL_SIZE * state.scale;
        context.strokeStyle = '#6b8ba4';
        context.setLineDash([8, 4]);
        context.strokeRect(
          AXIS_SIZE + (sector.x * layer.sectorSize * CELL_SIZE - state.viewX) * state.scale,
          AXIS_SIZE + (sector.y * layer.sectorSize * CELL_SIZE - state.viewY) * state.scale,
          size,
          size,
        );
        context.setLineDash([]);
      }
    }, [layer]);

    const updateView = useCallback(() => {
      const app = appRef.current;
      const container = galaxyRef.current;
      if (!app || !container || container.destroyed) return;
      const state = stateRef.current;
      state.minScale = Math.min(
        MAX_SCALE,
        fitScale(
          { width: app.screen.width - AXIS_SIZE, height: app.screen.height - AXIS_SIZE },
          { width: layer.width * CELL_SIZE, height: layer.height * CELL_SIZE },
        ) ?? MIN_SCALE,
      );
      state.scale = Math.max(state.scale, state.minScale);
      const viewWidth = (app.screen.width - AXIS_SIZE) / state.scale;
      const viewHeight = (app.screen.height - AXIS_SIZE) / state.scale;
      const mapWidth = layer.width * CELL_SIZE;
      const mapHeight = layer.height * CELL_SIZE;
      state.viewX = mapWidth <= viewWidth ? -(viewWidth - mapWidth) / 2 : clamp(state.viewX, 0, mapWidth - viewWidth);
      state.viewY = mapHeight <= viewHeight ? -(viewHeight - mapHeight) / 2 : clamp(state.viewY, 0, mapHeight - viewHeight);
      if (viewport.current) {
        viewport.current.setAttribute('x', String(Math.max(0, state.viewX / CELL_SIZE)));
        viewport.current.setAttribute('y', String(Math.max(0, state.viewY / CELL_SIZE)));
        viewport.current.setAttribute('width', String(Math.min(viewWidth / CELL_SIZE, layer.width)));
        viewport.current.setAttribute('height', String(Math.min(viewHeight / CELL_SIZE, layer.height)));
      }
      container.position.set(AXIS_SIZE - state.viewX * state.scale, AXIS_SIZE - state.viewY * state.scale);
      container.scale.set(state.scale);
      const worldOverlayElement = worldOverlayRef.current;
      if (worldOverlayElement) {
        worldOverlayElement.style.transform = `translate(${AXIS_SIZE - state.viewX * state.scale}px, ${AXIS_SIZE - state.viewY * state.scale}px) scale(${state.scale})`;
        worldOverlayElement.style.setProperty('--starmap-inverse-scale', String(1 / state.scale));
      }
      if (gridRef.current) {
        gridRef.current.visible = showGridRef.current && state.scale * CELL_SIZE >= 7;
        gridRef.current.alpha = Math.min(1, 2 / state.scale);
      }
      const level = detailLevel(state.scale);
      const inlineSystemsVisible = level === 'system';
      if (inlineSystemsRef.current) {
        inlineSystemsRef.current.visible = inlineSystemsVisible;
      }
      if (inlineSystemsVisible) {
        // Load system grids lazily, only for systems in the viewport.
        const minCx = Math.floor(state.viewX / CELL_SIZE);
        const maxCx = Math.ceil((state.viewX + viewWidth) / CELL_SIZE) + 1;
        const minCy = Math.floor(state.viewY / CELL_SIZE);
        const maxCy = Math.ceil((state.viewY + viewHeight) / CELL_SIZE) + 1;
        for (const field of indexRef.current.systems.values()) {
          const system = field.starSystem;
          if (
            !system ||
            field.cx < minCx || field.cx > maxCx || field.cy < minCy || field.cy > maxCy ||
            requestedSystemIdsRef.current.has(system.id) ||
            !canLoadInlineSystem(system)
          ) continue;
          requestedSystemIdsRef.current.add(system.id);
          void onOpenSystemRef.current(system, { select: false });
        }
      }
      if (inlineSystemsVisibleRef.current !== inlineSystemsVisible) {
        if (!inlineSystemsVisible) setCell(null);
        inlineSystemsVisibleRef.current = inlineSystemsVisible;
        onInlineSystemsVisibleChangeRef.current?.(inlineSystemsVisible);
      }
      if (sectorRef.current) {
        sectorRef.current.visible = showGridRef.current && level !== 'galaxy';
        sectorRef.current.alpha = Math.min(1, 1.5 / state.scale);
      }
      drawOverlay();
    }, [drawOverlay, layer]);

    const fitView = useCallback((visibleFields?: StarmapGalaxyFieldDto[]) => {
      const app = appRef.current;
      if (!app) return;
      const extent = { minX: 0, maxX: layer.width, minY: 0, maxY: layer.height };
      if (visibleFields?.length) {
        extent.minX = visibleFields[0].cx - 1;
        extent.maxX = visibleFields[0].cx;
        extent.minY = visibleFields[0].cy - 1;
        extent.maxY = visibleFields[0].cy;
        for (const field of visibleFields.slice(1)) {
          extent.minX = Math.min(extent.minX, field.cx - 1);
          extent.maxX = Math.max(extent.maxX, field.cx);
          extent.minY = Math.min(extent.minY, field.cy - 1);
          extent.maxY = Math.max(extent.maxY, field.cy);
        }
      }
      const state = stateRef.current;
      state.scale = clamp(
        Math.min(
          (app.screen.width - AXIS_SIZE) / ((extent.maxX - extent.minX) * CELL_SIZE),
          (app.screen.height - AXIS_SIZE) / ((extent.maxY - extent.minY) * CELL_SIZE),
        ),
        MIN_SCALE,
        MAX_SCALE,
      );
      state.viewX = (extent.minX + extent.maxX) * CELL_SIZE/2 - (app.screen.width - AXIS_SIZE)/(2*state.scale);
      state.viewY = (extent.minY + extent.maxY) * CELL_SIZE/2 - (app.screen.height - AXIS_SIZE)/(2*state.scale);
      updateView();
    }, [layer, updateView]);

    const drawMapOverlays = useCallback(() => {
      const graphics = mapOverlaysRef.current;
      if (!graphics) return;
      graphics.clear();
      const explored = new Set(fields.map((field) => `${field.cx}:${field.cy}`));
      if (showTerritory) {
        for (const cell of territoryCells(influence, (cx, cy) => explored.has(`${cx}:${cy}`))) {
          const color = Number.parseInt(cell.color.slice(1), 16) || 0x64748b;
          graphics.rect(cell.x, cell.y, CELL_SIZE, CELL_SIZE).fill({ color, alpha: 0.22 });
          for (const [x1, y1, x2, y2] of cell.edges) {
            graphics.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width: 1.2, alpha: 0.9 });
          }
        }
      }
      for (const field of fields) {
        const x = (field.cx - 1) * CELL_SIZE;
        const y = (field.cy - 1) * CELL_SIZE;
        const passable = field.passableOverride ?? field.fieldType.passable;
        if (showImpassable && (field.details?.isImpassable ?? (passable === false))) {
          graphics.rect(x + 2, y + 2, CELL_SIZE - 4, CELL_SIZE - 4).stroke({ color: 0xef4444, width: 2, alpha: 0.9 });
          graphics.moveTo(x + 4, y + 4).lineTo(x + CELL_SIZE - 4, y + CELL_SIZE - 4).stroke({ color: 0xef4444, width: 1.5, alpha: 0.75 });
        }
        if (showFieldEffects && field.effects?.length) {
          graphics.circle(x + CELL_SIZE - 7, y + 7, 4).fill({ color: 0xa855f7, alpha: 0.95 });
        }
        if (field.details?.tradePost) {
          graphics.circle(x + 7, y + CELL_SIZE - 7, 4.5).fill({ color: TRADE_POST_COLOR, alpha: 0.95 });
          graphics.circle(x + 7, y + CELL_SIZE - 7, 4.5).stroke({ color: 0x111111, width: 1 });
        }
      }
      if (showSensorCoverage) {
        for (const contact of contacts) {
          if (contact.sensorRange == null || contact.location.scope !== 'GALAXY') continue;
          const centerX = (contact.location.x - 0.5) * CELL_SIZE;
          const centerY = (contact.location.y - 0.5) * CELL_SIZE;
          const radius = contact.sensorRange * CELL_SIZE;
          graphics.circle(centerX, centerY, radius).fill({ color: 0x22d3ee, alpha: 0.08 });
          graphics.circle(centerX, centerY, radius).stroke({ color: 0x22d3ee, width: 1, alpha: 0.55 });
        }
      }
    }, [contacts, fields, influence, showFieldEffects, showImpassable, showSensorCoverage, showTerritory]);
    // Read through a ref so that new contacts never rebuild the Pixi app.
    const drawMapOverlaysRef = useRef(drawMapOverlays);
    useEffect(() => { drawMapOverlaysRef.current = drawMapOverlays; }, [drawMapOverlays]);

    const loadInlineSystem = useCallback(async (container: Container, grid: StarmapSystemGridDto, anchor: StarmapSystemListItemDto) => {
      const placement = getInlineSystemPlacement(grid, anchor);
      const { system, fields: systemFields, celestialObjects, colonyShields } = grid;
      const terrainFields = new Map(systemFields.map((field) => [`${field.sx},${field.sy}`, field.fieldType]));
      const objects = new Map((celestialObjects ?? []).map((object) => [object.id, object]));
      const stars = buildStarTileLayers(grid);
      const label = `${anchor.name} · ${anchor.cx}|${anchor.cy}`;
      if (label.length * placement.fieldPixelSize * 0.75 <= placement.frame.width) {
        const nameplate = new Text({
          text: label,
          style: { fill: 0xfbbf24, fontSize: placement.fieldPixelSize * 0.75 },
        });
        nameplate.position.set(placement.frame.x + placement.fieldPixelSize, placement.frame.y + placement.fieldPixelSize * 0.25);
        container.addChild(nameplate);
      }
      const frame = new Graphics();
      frame.rect(placement.frame.x, placement.frame.y, placement.frame.width, placement.frame.height).fill({ color: 0x000000, alpha: 0.95 });
      frame.rect(placement.frame.x, placement.frame.y, placement.frame.width, placement.frame.height).stroke({ color: 0x6adfff, width: 0.12, alpha: 0.8 });
      container.addChild(frame);
      const backgrounds = new Container();
      const icons = new Container();
      container.addChild(backgrounds, icons);
      const at = (x: number, y: number) => ({ x: placement.grid.x + (x - 1) * placement.fieldPixelSize, y: placement.grid.y + (y - 1) * placement.fieldPixelSize });
      await Promise.all(systemFields.map(async (field) => {
        const position = at(field.sx, field.sy);
        try {
          const appearance = terrainAppearance(field.fieldType, field.sx, field.sy);
          if (!appearance.image || container.destroyed) return;
          const texture = await loadTerrainTexture(appearance.image);
          if (container.destroyed) return;
          const sprite = new Sprite(texture);
          sprite.alpha = appearance.alpha;
          sprite.tint = appearance.tint;
          sprite.position.set(position.x, position.y);
          sprite.width = placement.fieldPixelSize;
          sprite.height = placement.fieldPixelSize;
          backgrounds.addChild(sprite);
          featherNebulaSprite(sprite, backgrounds, field.fieldType, [terrainFields.get(`${field.sx},${field.sy - 1}`), terrainFields.get(`${field.sx + 1},${field.sy}`), terrainFields.get(`${field.sx},${field.sy + 1}`), terrainFields.get(`${field.sx - 1},${field.sy}`)]);
        } catch {
          if (container.destroyed) return;
          const fallback = new Graphics();
          fallback.rect(position.x, position.y, placement.fieldPixelSize, placement.fieldPixelSize).fill({ color: 0x0a0a1a });
          backgrounds.addChild(fallback);
        }
        const tileId = stars.map((star) => getStarTileIdAt(star.config, field.sx, field.sy, star.center.x, star.center.y)).find((id) => id !== null) ?? null;
        if (tileId !== null) {
          try {
            const texture = await Assets.load(starTileImage(tileId));
            if (container.destroyed) return;
            const sprite = new Sprite(texture);
            sprite.position.set(position.x, position.y);
            sprite.width = placement.fieldPixelSize;
            sprite.height = placement.fieldPixelSize;
            icons.addChild(sprite);
            return;
          } catch { /* optional star asset */ }
        }
        const object = field.celestialObjectId ? objects.get(field.celestialObjectId) : undefined;
        if (object?.classId != null && !isStarClass(object.classId)) {
          const classId = object.classId;
          const drawEmojiFallback = () => {
            const text = new Text({
              text: SWU_TEST_PLANET_EMOJI[classId] ?? '🪐',
              style: { fontSize: placement.fieldPixelSize * 0.68 },
            });
            text.anchor.set(0.5);
            text.position.set(position.x + placement.fieldPixelSize / 2, position.y + placement.fieldPixelSize / 2);
            icons.addChild(text);
          };
          try {
            const shielded = (colonyShields ?? []).some(
              (shield) => shield.shielded && shield.posX === field.sx && shield.posY === field.sy,
            );
            const image = new Image();
            image.crossOrigin = 'anonymous';
            await new Promise<void>((resolve, reject) => {
              image.onload = () => resolve();
              image.onerror = () => reject();
              image.src = planetThumbnail(classId, {
                name: object.name,
                objectType: object.objectType,
                shielded,
              });
            });
            if (container.destroyed) return;
            const sprite = new Sprite(Texture.from(image));
            sprite.position.set(position.x + placement.fieldPixelSize * 0.075, position.y + placement.fieldPixelSize * 0.075);
            sprite.width = placement.fieldPixelSize * 0.85;
            sprite.height = placement.fieldPixelSize * 0.85;
            icons.addChild(sprite);
          } catch {
            if (container.destroyed) return;
            drawEmojiFallback();
          }
        }
      }));
      if (container.destroyed) return;
      for (const shield of colonyShields ?? []) {
        if (!shield.shielded) continue;
        // SWU-Planetengrafiken tragen den Schild selbst (…S-Variante) - kein zweiter Ring.
        const hasSwuShieldImage = (celestialObjects ?? []).some(
          (object) => object.posX === shield.posX && object.posY === shield.posY && isSwuClassId(object.classId),
        );
        if (hasSwuShieldImage) continue;
        const position = at(shield.posX, shield.posY);
        const graphic = new Graphics();
        graphic.circle(position.x + placement.fieldPixelSize / 2, position.y + placement.fieldPixelSize / 2, placement.fieldPixelSize * 0.48).stroke({ color: 0x22d3ee, width: 0.5, alpha: 0.85 });
        icons.addChild(graphic);
      }
      const localGrid = new Graphics();
      localGrid.visible = showGridRef.current;
      for (let x = 0; x <= system.maxX; x++) localGrid.moveTo(placement.grid.x + x * placement.fieldPixelSize, placement.grid.y).lineTo(placement.grid.x + x * placement.fieldPixelSize, placement.grid.y + placement.grid.height);
      for (let y = 0; y <= system.maxY; y++) localGrid.moveTo(placement.grid.x, placement.grid.y + y * placement.fieldPixelSize).lineTo(placement.grid.x + placement.grid.width, placement.grid.y + y * placement.fieldPixelSize);
      localGrid.stroke({ color: 0x71d8f9, width: 0.065, alpha: 0.38 });
      container.addChild(localGrid);
      localGrids.current.add(localGrid);
    }, []);

    const renderInlineSystems = useCallback(() => {
      const container = inlineSystemsRef.current;
      if (!container) return;
      localGrids.current.clear();
      for (const child of container.removeChildren()) child.destroy({ children: true });
      for (const id of openedSystemIdsRef.current) {
        const grid = systemGridsRef.current.get(id);
        const anchor = indexRef.current.systems.get(id)?.starSystem;
        if (grid && anchor) {
          const view = new Container();
          container.addChild(view);
          void loadInlineSystem(view, grid, anchor);
        }
      }
    }, [loadInlineSystem]);

    const renderGalaxy = useCallback(async (container: Container, signal: AbortSignal) => {
      const base = new Graphics();
      base.rect(0, 0, layer.width * CELL_SIZE, layer.height * CELL_SIZE).fill({ color: 0x000000 });
      container.addChild(base);
      const terrain = new Container();
      const icons = new Container();
      container.addChild(terrain, icons);
      const terrainFields = new Map(fields.map((field) => [`${field.cx},${field.cy}`, field.fieldType]));
      const visibleTerrainAt = (x: number, y: number) => {
        const type = terrainFields.get(`${x},${y}`);
        return type?.key === 'UNKNOWN' ? undefined : type;
      };
      await Promise.all(fields.map(async (field) => {
        if (field.fieldType.key === 'UNKNOWN') return;
        const x = (field.cx - 1) * CELL_SIZE;
        const y = (field.cy - 1) * CELL_SIZE;
        const neighbors = [
          visibleTerrainAt(field.cx, field.cy - 1),
          visibleTerrainAt(field.cx + 1, field.cy),
          visibleTerrainAt(field.cx, field.cy + 1),
          visibleTerrainAt(field.cx - 1, field.cy),
          visibleTerrainAt(field.cx - 1, field.cy - 1),
          visibleTerrainAt(field.cx + 1, field.cy - 1),
          visibleTerrainAt(field.cx + 1, field.cy + 1),
          visibleTerrainAt(field.cx - 1, field.cy + 1),
        ];
        try {
          const hasActiveNebulaVisual = field.fieldType.key !== 'UNKNOWN' &&
            field.fieldType.category === 'nebula' && Boolean(field.nebulaVisual);
          const canReceiveCloud = hasActiveNebulaVisual || isNebulaCloudSpace(field.fieldType);
          const generatedCloud = !field.nebulaTexture && canReceiveCloud
            ? getNebulaCloudPixiTexture(nebulaCloudIndex, field.cx, field.cy)
            : null;
          const cloudLoad = field.nebulaTexture
            ? Assets.load<Texture>(field.nebulaTexture).catch(() => null)
            : null;
          const appearance = terrainAppearance(
            field.nebulaTexture || generatedCloud ? { id: 1, key: 'EMPTY_SPACE' } : field.fieldType,
            field.cx,
            field.cy,
          );
          if (!appearance.image) return;
          const texture = await loadTerrainTexture(appearance.image);
          if (signal.aborted || container.destroyed) return;
          const sprite = new Sprite(texture);
          sprite.alpha = appearance.alpha;
          sprite.tint = appearance.tint;
          sprite.position.set(x, y);
          sprite.width = CELL_SIZE;
          sprite.height = CELL_SIZE;
          terrain.addChild(sprite);
          const cloudTexture = cloudLoad ? await cloudLoad : generatedCloud;
          if (signal.aborted || container.destroyed) return;
          if (cloudTexture) {
            const cloud = new Sprite(cloudTexture);
            cloud.position.set(x, y);
            cloud.width = cloud.height = CELL_SIZE;
            terrain.addChild(cloud);
          } else if (!cloudLoad) {
            featherNebulaSprite(sprite, terrain, field.fieldType, neighbors.slice(0, 4));
          }
        } catch {
          if (signal.aborted || container.destroyed) return;
          const fallback = new Graphics();
          fallback.rect(x, y, CELL_SIZE, CELL_SIZE).fill({ color: FIELD_TYPE_COLORS[field.fieldType.key] ?? 0x0a0a1a });
          terrain.addChild(fallback);
        }
        const type = field.systemTypeId ?? field.starSystem?.systemTypeId;
        if (signal.aborted || container.destroyed || !type) return;
        try {
          const texture = await Assets.load(field.starSystem?.isMapOnly ? starWarsMarkerImage(field.starSystem.landmarkKey, type) : systemTypeImage(type));
          if (signal.aborted || container.destroyed) return;
          const sprite = new Sprite(texture);
          const size = field.starSystem?.isMapOnly ? CELL_SIZE * 0.6 : CELL_SIZE * 1.15;
          sprite.position.set(x + (CELL_SIZE - size) / 2, y + (CELL_SIZE - size) / 2);
          sprite.width = size;
          sprite.height = size;
          icons.addChild(sprite);
        } catch {
          if (signal.aborted || container.destroyed) return;
          const marker = new Graphics();
          marker.circle(x + CELL_SIZE/2, y + CELL_SIZE/2, 4).fill({ color: 0xffe6a8 });
          icons.addChild(marker);
        }
      }));
    }, [fields, layer, nebulaCloudIndex]);

    useEffect(() => {
      if (!containerRef.current) return;
      const abort = new AbortController();
      setLoadingTerrain(true);
      const app = new Application();
      const initPromise = app.init({
        resizeTo: containerRef.current,
        background: 0x000000,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      }).then(() => {
        if (abort.signal.aborted || !containerRef.current) return;
        containerRef.current.insertBefore(app.canvas as HTMLCanvasElement, containerRef.current.firstChild);
        appRef.current = app;
        const galaxy = new Container();
        galaxyRef.current = galaxy;
        app.stage.addChild(galaxy);
        const fieldLayer = new Container();
        fieldLayerRef.current = fieldLayer;
        galaxy.addChild(fieldLayer);
        const mapOverlays = new Graphics();
        mapOverlaysRef.current = mapOverlays;
        galaxy.addChild(mapOverlays);
        const inlineLayer = new Container();
        inlineSystemsRef.current = inlineLayer;
        galaxy.addChild(inlineLayer);
        const sector = new Graphics();
        sectorRef.current = sector;
        galaxy.addChild(sector);
        const grid = new Graphics();
        gridRef.current = grid;
        galaxy.addChild(grid);
        for (let x = 0; x <= layer.width; x++) grid.moveTo(x * CELL_SIZE, 0).lineTo(x * CELL_SIZE, layer.height * CELL_SIZE);
        for (let y = 0; y <= layer.height; y++) grid.moveTo(0, y * CELL_SIZE).lineTo(layer.width * CELL_SIZE, y * CELL_SIZE);
        grid.stroke({ color: 0x67c9f6, width: 0.65, alpha: 0.22 });
        for (let x = 1; x * layer.sectorSize < layer.width; x++) sector.moveTo(x * layer.sectorSize * CELL_SIZE, 0).lineTo(x * layer.sectorSize * CELL_SIZE, layer.height * CELL_SIZE);
        for (let y = 1; y * layer.sectorSize < layer.height; y++) sector.moveTo(0, y * layer.sectorSize * CELL_SIZE).lineTo(layer.width * CELL_SIZE, y * layer.sectorSize * CELL_SIZE);
        sector.stroke({ color: 0x6adfff, width: 1, alpha: 0.49 });
        drawMapOverlaysRef.current();
        renderInlineSystems();
        const arrival = focusFieldRef.current;
        if (arrival) {
          const state = stateRef.current;
          state.scale = clamp(Math.max(state.scale, 1.5), MIN_SCALE, MAX_SCALE);
          state.viewX =
            (arrival.cx - 0.5) * CELL_SIZE -
            (app.screen.width - AXIS_SIZE) / (2 * state.scale);
          state.viewY =
            (arrival.cy - 0.5) * CELL_SIZE -
            (app.screen.height - AXIS_SIZE) / (2 * state.scale);
          updateView();
        } else {
          fitView();
        }
        setReady(true);
      });
      return () => {
        abort.abort();
        appRef.current = null;
        galaxyRef.current = null;
        fieldLayerRef.current = null;
        mapOverlaysRef.current = null;
        inlineSystemsRef.current = null;
        sectorRef.current = null;
        localGrids.current.clear();
        gridRef.current = null;
        setReady(false);
        void initPromise.then(() => app.destroy(true, { children: true }));
      };
    }, [fitView, layer, renderInlineSystems, updateView]);

    useEffect(() => {
      const parent = fieldLayerRef.current;
      if (!ready || !parent) return;
      const abort = new AbortController();
      const drawing = new Container();
      parent.addChild(drawing);
      setLoadingTerrain(true);
      void renderGalaxy(drawing, abort.signal).finally(() => {
        if (!abort.signal.aborted) setLoadingTerrain(false);
      });
      return () => {
        abort.abort();
        if (!parent.destroyed) {
          parent.removeChildren();
          drawing.destroy({ children: true });
        }
      };
    }, [ready, renderGalaxy]);

    const centerAt = useCallback((cx: number, cy: number, fitSystem = false) => {
      const app = appRef.current;
      if (!app) return;
      const state = stateRef.current;
      const scale = fitSystem
        ? Math.max(3, (Math.min(app.screen.width, app.screen.height) - AXIS_SIZE - 14) / CELL_SIZE)
        : Math.max(state.scale, 1.5);
      state.scale = clamp(scale, MIN_SCALE, MAX_SCALE);
      state.viewX = (cx - 0.5) * CELL_SIZE - (app.screen.width - AXIS_SIZE) / (2 * state.scale);
      state.viewY = (cy - 0.5) * CELL_SIZE - (app.screen.height - AXIS_SIZE) / (2 * state.scale);
      updateView();
    }, [updateView]);

    useEffect(() => {
      if (ready && focusField) centerAt(focusField.cx, focusField.cy);
    }, [focusField?.cx, focusField?.cy, ready, centerAt]);

    useEffect(() => { drawMapOverlays(); }, [drawMapOverlays]);
    useEffect(() => { renderInlineSystems(); }, [renderInlineSystems, openedSystemIds, systemGrids]);
    useEffect(() => {
      cellRef.current = cell;
      updateView();
    }, [cell, index, revision, systemGrids, selectedField, selectedSector, showGrid, updateView]);
    useEffect(() => { setCell(null); }, [revision, selectedField?.id]);

    useEffect(() => {
      if (!ready) return;
      const canvas = appRef.current?.canvas as HTMLCanvasElement | undefined;
      if (!canvas) return;
      const abort = new AbortController();
      const toWorld = (event: PointerEvent | WheelEvent) => {
        const rect = canvas.getBoundingClientRect();
        const state = stateRef.current;
        return {
          mouseX: event.clientX - rect.left - AXIS_SIZE,
          mouseY: event.clientY - rect.top - AXIS_SIZE,
          worldX: state.viewX + (event.clientX - rect.left - AXIS_SIZE) / state.scale,
          worldY: state.viewY + (event.clientY - rect.top - AXIS_SIZE) / state.scale,
        };
      };
      canvas.style.touchAction = 'none';
      const pointers = new Map<number, {x: number; y: number}>();
      function track(event: PointerEvent) {
        const { mouseX: x, mouseY: y } = toWorld(event);
        pointers.set(event.pointerId, { x, y });
      }
      canvas.addEventListener('pointercancel', () => {
        pointers.clear();
        stateRef.current.dragging = false;
      }, { signal: abort.signal });
      canvas.addEventListener('wheel', (event) => {
        event.preventDefault();
        const state = stateRef.current;
        const point = toWorld(event);
        if (event.deltaY < 0 && state.scale >= 2.4) {
          const field = getFieldAt(point.worldX, point.worldY);
          if (field?.starSystem && canLoadInlineSystem(field.starSystem)) void onOpenSystemRef.current(field.starSystem, {select:false});
        }
        zoomAt(state, event.deltaY < 0 ? 1.15 : 1 / 1.15, { x: point.mouseX, y: point.mouseY });
        updateView();
      }, { passive: false, signal: abort.signal });
      canvas.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const state = stateRef.current;
        track(event);
        canvas.setPointerCapture(event.pointerId);
        if (pointers.size > 1) {
          state.dragMoved = true;
          return;
        }
        state.dragging = true;
        state.dragMoved = false;
        state.dragStartX = event.clientX;
        state.dragStartY = event.clientY;
        state.dragViewX = state.viewX;
        state.dragViewY = state.viewY;
      }, { signal: abort.signal });
      canvas.addEventListener('pointermove', (event) => {
        const state = stateRef.current;
        const rect = canvas.getBoundingClientRect();
        state.mouseX = event.clientX - rect.left;
        state.mouseY = event.clientY - rect.top;
        if (state.dragging) {
          if (!pointers.has(event.pointerId)) return;
          const previous = pinch(pointers);
          track(event);
          const current = pinch(pointers);
          if (previous && current) {
            zoomAt(state, current.distance / previous.distance, previous, current);
            updateView();
            return;
          }
          const dx = event.clientX - state.dragStartX;
          const dy = event.clientY - state.dragStartY;
          state.dragMoved ||= Math.abs(dx) > 3 || Math.abs(dy) > 3;
          state.viewX = state.dragViewX - dx / state.scale;
          state.viewY = state.dragViewY - dy / state.scale;
          updateView();
          return;
        }
        const point = toWorld(event);
        const field = getFieldAt(point.worldX, point.worldY);
        if (field !== state.hoveredField) onFieldHoverRef.current?.(field);
        state.hoveredField = field;
        const tooltip = tooltipRef.current;
        if (tooltip && !field) tooltip.style.display = 'none';
        if (tooltip && field) {
          tooltip.textContent = fieldTooltipLines(field).join('\n');
          tooltip.style.display = 'block';
          tooltip.style.left = `${state.mouseX + 12}px`;
          tooltip.style.top = `${state.mouseY + 12}px`;
        }
      }, { signal: abort.signal });
      canvas.addEventListener('pointerup', (event) => {
        const state = stateRef.current;
        if (!pointers.delete(event.pointerId)) return;
        canvas.releasePointerCapture(event.pointerId);
        if (pointers.size) {
          const [remaining] = pointers.values();
          const rect = canvas.getBoundingClientRect();
          state.dragStartX = remaining.x + rect.left + AXIS_SIZE;
          state.dragStartY = remaining.y + rect.top + AXIS_SIZE;
          state.dragViewX = state.viewX;
          state.dragViewY = state.viewY;
          return;
        }
        state.dragging = false;
        if (!state.dragMoved) {
          const point = toWorld(event);
          const field = getFieldAt(point.worldX, point.worldY);
          const anchor = field?.starSystem;
          const data = anchor && systemGridsRef.current.get(anchor.id);
          if (anchor && data && detailLevel(state.scale) === 'system' &&
              selectedFieldRef.current?.id === field?.id) {
            const {grid, fieldPixelSize} = getInlineSystemPlacement(data, anchor);
            const sx = Math.floor((point.worldX-grid.x)/fieldPixelSize)+1;
            const sy = Math.floor((point.worldY-grid.y)/fieldPixelSize)+1;
            if (sx>=1 && sy>=1 && sx<=data.system.maxX && sy<=data.system.maxY) {
              setCell({systemId:anchor.id,sx,sy});
              return;
            }
          }
          setCell(null);
          onFieldClickRef.current?.(field);
          if (field?.starSystem && canLoadInlineSystem(field.starSystem)) {
            if (field.starSystem.id === selectedSystemRef.current?.id && state.scale >= 3) void onOpenSystemRef.current(field.starSystem);
            else onSelectSystemRef.current(field.starSystem);
          }
        }
      }, { signal: abort.signal });
      canvas.addEventListener('pointerleave', () => {
        stateRef.current.hoveredField = null;
        onFieldHoverRef.current?.(null);
        if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      }, { signal: abort.signal });
      return () => abort.abort();
    }, [getFieldAt, updateView, ready]);

    useEffect(() => {
      const resize = () => {
        const canvas = overlayRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
        canvas.style.width = `${rect.width}px`;
        canvas.style.height = `${rect.height}px`;
        drawOverlay();
      };
      resize();
      let previousWidth = containerRef.current?.clientWidth;
      let previousHeight = containerRef.current?.clientHeight;
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
        const element = containerRef.current;
        if (!element) return;
        const state = stateRef.current;
        if (previousWidth && previousHeight) {
          state.viewX += (previousWidth - element.clientWidth) / (2 * state.scale);
          state.viewY += (previousHeight - element.clientHeight) / (2 * state.scale);
        }
        previousWidth = element.clientWidth;
        previousHeight = element.clientHeight;
        appRef.current?.resize?.();
        resize();
        updateView();
      });
      if (containerRef.current) observer?.observe(containerRef.current);
      window.addEventListener('resize', resize);
      return () => {
        observer?.disconnect();
        window.removeEventListener('resize', resize);
      };
    }, [drawOverlay, updateView]);

    const zoom = useCallback((factor: number) => {
      const screen = appRef.current?.screen;
      if (!screen) return;
      zoomAt(stateRef.current, factor, { x: (screen.width - AXIS_SIZE)/2, y: (screen.height - AXIS_SIZE)/2 });
      updateView();
    }, [updateView]);

    useImperativeHandle(ref, () => ({
      centerAt,
      zoomIn: () => zoom(1.3),
      zoomOut: () => zoom(1/1.3),
      fitView,
      openSystem: () => {
        const system = selectedSystemRef.current;
        if (system && canLoadInlineSystem(system)) void onOpenSystemRef.current(system);
      },
    }), [centerAt, fitView, zoom]);

    const selectedGrid = cell && systemGrids.get(cell.systemId);
    const localObject = selectedGrid?.celestialObjects?.find(o => o.posX === cell?.sx && o.posY === cell?.sy);
    return (
      <div ref={containerRef} tabIndex={0} role="region" aria-label={t('Sternenkarte')}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          const state = stateRef.current;
          const step = 60 / state.scale;
          switch (event.key) {
            case '+': zoom(1.3); break;
            case '-': zoom(1/1.3); break;
            case 'Home': fitView(fields); break;
            case 'ArrowLeft': state.viewX -= step; break;
            case 'ArrowRight': state.viewX += step; break;
            case 'ArrowUp': state.viewY -= step; break;
            case 'ArrowDown': state.viewY += step; break;
            default: return;
          }
          event.preventDefault();
          updateView();
        }} className="map-screen relative w-full h-full min-h-[280px] rounded-lg border border-swu-border overflow-hidden bg-black">
        {loadingTerrain && <div role="status" className="pointer-events-none absolute bottom-2 right-2 z-20 rounded bg-black/80 px-2 py-1 text-sm text-swu-muted">{t('Sternenkarte wird geladen …')}</div>}
        <div
          ref={worldOverlayRef}
          className="absolute left-0 top-0 z-10 pointer-events-none origin-top-left"
          style={{ width: layer.width * CELL_SIZE, height: layer.height * CELL_SIZE }}
        >
          {worldOverlay}
        </div>
        <canvas ref={overlayRef} className="absolute inset-0 pointer-events-none z-10" />
        <div className="absolute bottom-3 right-3 z-20 rounded-md border border-swu-border bg-swu-bg/95 p-1 shadow-lg">
          <button className="block w-full px-2 py-1 text-[11px] text-swu-muted" aria-expanded={mini}
            onClick={() => setMini(!mini)}>{t('Minikarte')} {mini ? '−' : '+'}</button>
          <svg aria-hidden="true" viewBox={`0 0 ${layer.width} ${layer.height}`}
            style={{display: mini ? 'block' : 'none', aspectRatio: layer.width / layer.height}}
            className="w-20 max-h-32 cursor-crosshair bg-black lg:w-32" preserveAspectRatio="none"
            onClick={event => {
              const box = event.currentTarget.getBoundingClientRect();
              centerAt((event.clientX-box.left)*layer.width/box.width+.5, (event.clientY-box.top)*layer.height/box.height+.5);
            }}>
            <path d={knownPath} fill="#243653" />
            {Array.from(index.systems.values(), f =>
              <circle key={f.id} cx={f.cx-.5} cy={f.cy-.5} r={.55} fill="#a5d6ff" />)}
            <rect ref={viewport} fill="#eab308" fillOpacity=".08" stroke="#fde68a" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        {cell && selectedGrid && cell.systemId === selectedField?.starSystem?.id && (
          <div className="map-coordinate pointer-events-none absolute bottom-3 left-3 z-20 max-w-[55%] rounded border border-swu-border bg-swu-bg/95 px-2 py-1 text-xs text-amber-200" aria-live="polite">
            {localObject?.name ?? selectedGrid.system.name} · {cell.sx}|{cell.sy}
          </div>
        )}
        <div ref={tooltipRef} className="absolute z-20 pointer-events-none hidden rounded bg-black/90 border border-swu-border px-2 py-1 text-[11px] text-swu-primary whitespace-pre-line max-w-72" />
      </div>
    );
  },
);
