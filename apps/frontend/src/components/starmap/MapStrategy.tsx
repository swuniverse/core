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
}: {
  layerId: number;
  fields: Field[];
  mode: Mode;
  revision: number;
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
        return (
          a &&
          b && (
            <line
              key={i}
              x1={(a.cx - 0.5) * size}
              y1={(a.cy - 0.5) * size}
              x2={(b.cx - 0.5) * size}
              y2={(b.cy - 0.5) * size}
              stroke="#67e8f9"
              strokeWidth="2"
              opacity=".8"
              strokeDasharray="6 3"
              vectorEffect="non-scaling-stroke"
            />
          )
        );
      })}
    </svg>
  );
}
