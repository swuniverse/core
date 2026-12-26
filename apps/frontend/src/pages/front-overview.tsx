import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  CivilWarFrontDto,
  FrontMissionTarget,
  FrontMissionKind,
} from '@swuniverse/shared';
import {
  ControlBar,
  signed,
  styles,
} from '../components/starmap/CivilWarOverlay';
import { MISSION_TEXT } from '../lib/front-missions';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';

type Target = Pick<
  FrontMissionTarget,
  'name' | 'systemId' | 'cx' | 'cy' | 'layerId' | 'score'
> & {
  status: CivilWarFrontDto['status'];
  orders: { kind: FrontMissionKind; done: boolean }[];
};
function useFeed<T>(path: string) {
  const [rows, setRows] = useState<T[]>();
  useLiveEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api.get<T[]>('/front-missions/' + path);
        if (active && Array.isArray(data)) setRows(data);
      } catch {
        if (active) setRows([]);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [path]);
  return rows;
}
const KINDS = Object.keys(MISSION_TEXT).length;
// One mission moves the score by at most three points.
const nearTakeover = (score: number) =>
  Math.abs(score) >= 58 && Math.abs(score) <= 60;

export function FrontOverview() {
  const targets = useFeed<Target>('overview');
  if (!targets?.length) return null;
  return (
    <section
      data-tutorial="front-overview"
      className="border border-swu-border bg-swu-surface/70"
    >
      <header className="flex justify-between gap-3 border-b border-swu-border px-3 py-2 text-xs font-bold text-swu-primary">
        <h2>Lagezentrum · Galaktischer Bürgerkrieg</h2>
        <Link
          to="/missions"
          className="whitespace-nowrap text-swu-muted hover:text-swu-accent max-lg:-my-1 max-lg:py-1"
        >
          Alle Einsätze →
        </Link>
      </header>
      <div className="divide-y divide-swu-border/60">
        {targets.map((t) => {
          const [symbol, label, color] = styles[t.status];
          const done = t.orders.filter((o) => o.done).length;
          const accepted = t.orders.length - done;
          const open = KINDS - t.orders.length;
          return (
            <Link
              key={t.systemId}
              to={'/missions?system=' + t.systemId}
              className="group grid gap-x-5 gap-y-1 px-3 py-2 text-xs hover:bg-white/5 md:grid-cols-[minmax(7rem,1fr)_minmax(10rem,1.3fr)_minmax(0,19rem)] md:items-center"
            >
              <span>
                <strong className="block text-swu-text group-hover:text-swu-accent">
                  {t.name}
                </strong>
                <span className="text-swu-muted">
                  {t.cx} | {t.cy}
                </span>
              </span>
              <span>
                <span className="flex justify-between gap-2">
                  <span className={color}>
                    {symbol} {label}
                  </span>
                  <span className="tabular-nums">{signed(t.score)}</span>
                </span>
                <ControlBar score={t.score} />
                {nearTakeover(t.score) && (
                  <span className="text-swu-warning">
                    Kurz vor der Übernahme
                  </span>
                )}
              </span>
              <span className="flex flex-wrap gap-x-3 text-swu-muted md:justify-end">
                {accepted > 0 && (
                  <span className="text-swu-warning">
                    ◐ {accepted} angenommen
                  </span>
                )}
                {open > 0 && <span>○ {open} offen</span>}
                {done > 0 && (
                  <span className="text-swu-positive">✓ {done} erledigt</span>
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
const messages = {
  REBEL: 'Die Rebellenallianz übernimmt die Kontrolle über ein Frontsystem.',
  EMPIRE: 'Das Imperium übernimmt die Kontrolle über ein Frontsystem.',
  CONTESTED: 'Ein Frontsystem ist wieder umkämpft.',
  REBEL_INFLUENCE:
    'Ein Frontsystem steht nun unter dem Einfluss der Rebellenallianz.',
  EMPIRE_INFLUENCE: 'Ein Frontsystem steht nun unter imperialem Einfluss.',
};
export function FrontReports() {
  const reports = useFeed<{ at: string; status: CivilWarFrontDto['status'] }>(
    'reports',
  );
  if (!reports?.length) return null;
  return (
    <details className="mb-3 rounded border border-swu-border p-3 text-sm" open>
      <summary className="cursor-pointer font-bold text-swu-primary">
        Frontmeldungen
      </summary>
      {reports.map((r, i) => (
        <p key={i} className="mt-2">
          <time dateTime={r.at}>
            {new Date(r.at).toLocaleString('de-DE', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </time>{' '}
          · {messages[r.status]}
        </p>
      ))}
    </details>
  );
}
