import { borderPaths, type frontLayout } from './front-borders';
import { Link } from 'react-router-dom';
import { useState, useMemo } from 'react';
import type { CivilWarFrontDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { STARMAP_CELL_SIZE } from '../../lib/starmap-render';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { localeTag, t } from '../../lib/i18n';

export const styles = {
  get REBEL() { return ['▲', t('Rebellenallianz kontrolliert'), 'text-red-400'] as const; },
  get REBEL_INFLUENCE() { return ['△', t('Einfluss der Rebellenallianz'), 'text-red-400'] as const; },
  get CONTESTED() { return ['◆', t('Umkämpft'), 'text-amber-400'] as const; },
  get EMPIRE_INFLUENCE() { return ['▽', t('Imperialer Einfluss'), 'text-blue-400'] as const; },
  get EMPIRE() { return ['▼', t('Imperium kontrolliert'), 'text-blue-400'] as const; },
} as const;

export function useCivilWarFront(layerId: number | null) {
  const [data, setData] = useState<{
    layerId: number;
    targets: CivilWarFrontDto[];
    failed: boolean;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useLiveEffect(() => {
    let active = true;
    if (layerId === null) {
      setData(null);
      return;
    }
    api
      .get<CivilWarFrontDto[]>('/starmap/layers/' + layerId + '/front')
      .then((targets) => {
        if (active) setData({ layerId, targets, failed: false });
      })
      .catch(() => {
        if (active) setData({ layerId, targets: [], failed: true });
      });
    return () => {
      active = false;
    };
  }, [layerId, revision]);
  const current = data?.layerId === layerId ? data : null;
  return {
    targets: current?.targets ?? [],
    failed: current?.failed,
    loading: !current,
    refresh: () => setRevision((v) => v + 1),
  };
}

export function CivilWarOverlay({
  targets,
  cells,
}: ReturnType<typeof frontLayout>) {
  const paths = useMemo(() => borderPaths(cells), [cells]);
  return (
    <>
      {paths.length > 0 && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          fill="none"
        >
          {paths.map(({ color, kind, d }) => (
            <path
              key={color + kind}
              d={d}
              stroke={color}
              strokeOpacity={kind === 'inner' ? 0.8 : 1}
              style={{
                strokeWidth:
                  kind === 'inner'
                    ? 'clamp(0.6px, calc(1.25px * var(--starmap-inverse-scale, 1)), 2px)'
                    : 'clamp(1.5px, calc(3px * var(--starmap-inverse-scale, 1)), 4px)',
              }}
              strokeDasharray={kind === 'dashed' ? '6 4' : undefined}
            />
          ))}
        </svg>
      )}
      {targets.map((target) => {
        const [symbol, label, color] = styles[target.status];
        return (
          <span
            key={target.systemId}
            role="img"
            aria-label={target.name + ' · ' + label}
            className={
              'pointer-events-none absolute grid size-4 place-items-center rounded-full border border-current bg-slate-950 text-[11px] leading-none ' +
              color
            }
            style={{
              left: (target.cx - 0.85) * STARMAP_CELL_SIZE,
              top: (target.cy - 0.85) * STARMAP_CELL_SIZE,
              transform:
                'translate(-50%, -50%) scale(var(--starmap-inverse-scale, 1))',
            }}
          >
            {symbol}
          </span>
        );
      })}
    </>
  );
}

export const signed = (n: number) => (n > 0 ? '+' + n : String(n));

/** Control of a front system: Empire on the left, Rebel Alliance on the right. */
export function ControlBar({ score }: { score: number }) {
  return (
    <div
      aria-hidden="true"
      className="relative my-2 flex h-1.5 rounded-full bg-amber-500/60"
    >
      <span className="w-1/5 rounded-l-full bg-blue-500" />
      <span className="w-1/5 bg-blue-400/50" />
      <span className="ml-auto w-1/5 bg-red-400/50" />
      <span className="w-1/5 rounded-r-full bg-red-500" />
      <span
        className="absolute -top-0.5 h-2.5 w-0.5 bg-white"
        style={{ left: (100 + score) / 2 + '%' }}
      />
    </div>
  );
}

export function FrontDetails({ target }: { target: CivilWarFrontDto }) {
  const [symbol, label, color] = styles[target.status];
  const change = target.lastChange;
  return (
    <section
      data-tutorial="front-control"
      className="my-2 rounded border border-swu-border bg-black/30 p-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2 font-semibold">
        <span className={color}>
          {symbol} {label}
        </span>
        <span className="tabular-nums">{signed(target.score)}</span>
      </div>
      <ControlBar score={target.score} />
      <div className="flex justify-between text-[10px]">
        <span className="text-blue-300">{t('−100 Imperium')}</span>
        <span className="text-red-300">{t('Allianz +100')}</span>
      </div>
      <p className="mt-2">
        {change
          ? `${t('Letzte Änderung')} ` +
            signed(change.delta) +
            ' · ' +
            new Date(change.at).toLocaleString(localeTag(), {
              dateStyle: 'short',
              timeStyle: 'short',
            })
          : t('Noch keine Änderung')}
      </p>
      <p className="mt-1 text-swu-muted">
        {t('Kontrolle ab −61 oder +61. Koloniebesitz bleibt unverändert.')}
      </p>
      <Link
        className="text-swu-primary underline"
        to={'/missions?system=' + target.systemId}
      >
        {t('Zum Einsatz')}
      </Link>
    </section>
  );
}
