import { useState } from 'react';
import type {
  StarmapGalaxyFieldDto as Field,
  StarmapLaneDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { STARMAP_CELL_SIZE as size } from '../../lib/starmap-render';
import { t } from '../../lib/i18n';

export const modes = [
  'Eigene Filter',
  'Standard',
  'Politik',
  'Militär',
  'Navigation',
  'Erkundung',
  'Wirtschaft',
] as const;
export type Mode = (typeof modes)[number];

export function MapStrategy({
  layerId,
  fields,
  mode,
  revision,
  selectedId,
}: {
  layerId: number;
  fields: Field[];
  mode: Mode;
  revision: number;
  selectedId?: number;
}) {
  const [lanes, setLanes] = useState<StarmapLaneDto[]>([]);
  useLiveEffect(() => {
    if (mode !== 'Navigation') return;
    let active = true;
    api
      .get<StarmapLaneDto[]>(`/starmap/layers/${layerId}/navigation`)
      .then((data) => {
        if (active) setLanes(data);
      })
      .catch(() => {
        if (active) setLanes([]);
      });
    return () => {
      active = false;
    };
  }, [layerId, mode, revision]);

  if (mode === 'Wirtschaft')
    return (
      <>
        {fields.map(
          (field) =>
            field.details?.tradePost && (
              <span
                key={field.id}
                className="absolute whitespace-nowrap rounded border border-amber-400/60 bg-black/90 px-1 text-xs text-amber-300"
                style={{
                  left: (field.cx - 0.5) * size,
                  top: (field.cy - 0.5) * size,
                  transform:
                    'translate(-50%, -50%) scale(var(--starmap-inverse-scale))',
                }}
              >
                ● {field.details.tradePost.name}
              </span>
            ),
        )}
      </>
    );
  if (mode !== 'Navigation') return null;
  const systems = new Map(
    fields.flatMap((field) =>
      field.starSystem ? [[field.starSystem.id, field] as const] : [],
    ),
  );
  return (
    <svg
      className="absolute inset-0 size-full"
      aria-label={t('Hyperraumrouten')}
    >
      {lanes.map(({ from, to }, i) => {
        const a = systems.get(from);
        const b = systems.get(to);
        const active = selectedId === from || selectedId === to;
        return (
          a &&
          b && (
            <g key={i}>
              <line
                x1={(a.cx - 0.5) * size}
                y1={(a.cy - 0.5) * size}
                x2={(b.cx - 0.5) * size}
                y2={(b.cy - 0.5) * size}
                stroke="#67e8f9"
                strokeWidth={active ? 1.8 : 1}
                opacity={active ? 0.95 : 0.5}
                vectorEffect="non-scaling-stroke"
              />
              {active && (
                <line
                  className="map-route-pulse"
                  x1={(a.cx - 0.5) * size}
                  y1={(a.cy - 0.5) * size}
                  x2={(b.cx - 0.5) * size}
                  y2={(b.cy - 0.5) * size}
                  pathLength="100"
                  stroke="#fff"
                  strokeWidth="2"
                  strokeDasharray="4 96"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )
        );
      })}
    </svg>
  );
}
