import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { StarmapInfluenceAreaDto, StarmapLayerDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { STARMAP_CELL_SIZE as MAP_CELL } from '../../lib/starmap-render';
import { CivilWarOverlay, ControlBar, signed, styles, useCivilWarFront } from '../starmap/CivilWarOverlay';
import { useFrontAccess } from '../starmap/FrontAccess';
import { frontLayout } from '../starmap/front-borders';
import { territoryCells } from '../starmap/territory';
import type { LocalMapResponse } from './LssMap';
import { t } from '../../lib/i18n';

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** The front around the ship; only systems the player knows come from the server. */
function useLssFront(localMap: LocalMapResponse) {
  const unlocked = useFrontAccess();
  const active = unlocked && localMap.context?.lssMode === 'FRONT';
  return { active, ...useCivilWarFront(active ? (localMap.context?.layerId ?? null) : null) };
}

function useTerritory(localMap: LocalMapResponse, bounds: Bounds) {
  const active = localMap.mode === 'galaxy' && localMap.context?.lssMode === 'TERRITORY';
  const layerId = active ? (localMap.context?.layerId ?? null) : null;
  const { minX, maxX, minY, maxY } = bounds;
  const [areas, setAreas] = useState<StarmapInfluenceAreaDto[]>([]);
  useEffect(() => {
    let current = true;
    if (layerId === null) {
      setAreas([]);
      return;
    }
    const load = async () => {
      const layer = (await api.get<StarmapLayerDto[]>('/starmap/layers')).find(({ id }) => id === layerId);
      if (!layer) return [];
      const sector = (position: number) => Math.floor((position - 1) / layer.sectorSize);
      const requests: Array<Promise<StarmapInfluenceAreaDto[]>> = [];
      for (let y = sector(minY); y <= sector(maxY); y++)
        for (let x = sector(minX); x <= sector(maxX); x++)
          requests.push(api.get<StarmapInfluenceAreaDto[]>(`/starmap/layers/${layerId}/influence/${x}/${y}`));
      return (await Promise.all(requests)).flat();
    };
    load()
      .then((loaded) => {
        if (current) setAreas(loaded);
      })
      .catch(() => {
        if (current) setAreas([]);
      });
    return () => {
      current = false;
    };
  }, [layerId, minX, maxX, minY, maxY]);
  return areas;
}

/** Draws the chosen LSS filter over the sensor grid, in the same look as the star map. */
export function LssFilterOverlay({
  localMap,
  bounds,
  cellSize,
}: {
  localMap: LocalMapResponse;
  bounds: Bounds;
  cellSize: number;
}) {
  const mode = localMap.context?.lssMode;
  const front = useLssFront(localMap);
  const territory = useTerritory(localMap, bounds);
  const { minX, maxX, minY, maxY } = bounds;
  const { targets } = front;
  const layout = useMemo(() => {
    // One field more on each side, so that the sensor range does not look like a border.
    const systems = new Map(targets.map((target) => [`${target.cx}:${target.cy}`, target]));
    const field = (cx: number, cy: number) => ({
      cx,
      cy,
      starSystemId: systems.get(`${cx}:${cy}`)?.systemId ?? null,
      fieldType: { key: 'EMPTY_SPACE' },
    });
    const fields = targets.map((target) => field(target.cx, target.cy));
    for (let y = minY - 1; y <= maxY + 1; y++)
      for (let x = minX - 1; x <= maxX + 1; x++) fields.push(field(x, y));
    return frontLayout(fields, targets);
  }, [targets, minX, maxX, minY, maxY]);

  let content: ReactNode = null;
  if (mode === 'IMPASSABLE') {
    content = (
      <Shapes>
        {localMap.fields
          .filter((field) => !field.redacted && field.isPassable === false)
          .map((field) => {
            const [cx, cy] = 'cx' in field ? [field.cx, field.cy] : [field.sx, field.sy];
            const x = (cx - 1) * MAP_CELL;
            const y = (cy - 1) * MAP_CELL;
            return (
              <g key={`${cx}:${cy}`} data-impassable={`${cx}:${cy}`} stroke="#ef4444">
                <rect x={x + 2} y={y + 2} width={MAP_CELL - 4} height={MAP_CELL - 4} strokeWidth={2} strokeOpacity={0.9} />
                <path d={`M${x + 4} ${y + 4}l${MAP_CELL - 8} ${MAP_CELL - 8}`} strokeWidth={1.5} strokeOpacity={0.75} />
              </g>
            );
          })}
      </Shapes>
    );
  } else if (mode === 'TERRITORY' && localMap.mode === 'galaxy') {
    content = (
      <Shapes>
        {territoryCells(territory).map(({ x, y, color, edges }) => (
          <g key={`${x}:${y}`} data-territory={`${x / MAP_CELL + 1}:${y / MAP_CELL + 1}`}>
            <rect x={x} y={y} width={MAP_CELL} height={MAP_CELL} fill={color} fillOpacity={0.22} />
            <path
              d={edges.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('')}
              stroke={color}
              strokeWidth={1.2}
              strokeOpacity={0.9}
            />
          </g>
        ))}
      </Shapes>
    );
  } else if (front.active && localMap.mode === 'galaxy') {
    content = <CivilWarOverlay {...layout} />;
  }
  if (!content) return null;

  const scale = cellSize / MAP_CELL;
  return (
    <div
      data-testid="lss-filter"
      className="pointer-events-none absolute bottom-0 right-0 z-20 overflow-hidden"
      style={{ width: (maxX - minX + 1) * cellSize, height: (maxY - minY + 1) * cellSize }}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: maxX * MAP_CELL,
          height: maxY * MAP_CELL,
          transform: `scale(${scale}) translate(${-(minX - 1) * MAP_CELL}px, ${-(minY - 1) * MAP_CELL}px)`,
        }}
      >
        {content}
      </div>
    </div>
  );
}

function Shapes({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" className="absolute inset-0 h-full w-full" fill="none">
      {children}
    </svg>
  );
}

/** One line above the sensor grid for filters whose answer is not a mark on a field. */
export function LssFilterStatus({ localMap }: { localMap: LocalMapResponse }) {
  const front = useLssFront(localMap);
  let text: ReactNode = null;
  if (localMap.mode === 'system' && localMap.context?.lssMode === 'TERRITORY') {
    text = t('Territorium ist nur außerhalb von Sternensystemen sichtbar.');
  } else if (front.active) {
    const target =
      localMap.mode === 'system'
        ? front.targets.find(({ systemId }) => systemId === localMap.systemId)
        : undefined;
    if (front.loading) text = t('Front wird geladen …');
    else if (front.failed)
      text = (
        <button type="button" className="underline" onClick={front.refresh}>
          {t('Front erneut laden')}
        </button>
      );
    else if (target) {
      const [symbol, label, color] = styles[target.status];
      text = (
        <>
          <span className={`flex justify-between gap-3 font-semibold ${color}`}>
            <span>
              {symbol} {label}
            </span>
            <span className="tabular-nums">{signed(target.score)}</span>
          </span>
          <ControlBar score={target.score} />
        </>
      );
    } else if (localMap.mode === 'system') text = t('Dieses System ist kein Frontsystem.');
  }
  return text ? (
    <div role="status" className="mb-2 max-w-sm border border-swu-border bg-black/30 px-2 py-1 text-xs text-swu-muted">
      {text}
    </div>
  ) : null;
}
