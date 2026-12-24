import { FrontTourButton } from '../components/tutorial/FrontTour';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type {
  CivilWarFrontDto,
  FrontMissionTarget,
  FrontMissionKind,
} from '@swuniverse/shared';
import { styles } from '../components/starmap/CivilWarOverlay';
import { api } from '../services/api';

type Target = Pick<
  FrontMissionTarget,
  'name' | 'systemId' | 'cx' | 'cy' | 'layerId' | 'score'
> & {
  status: CivilWarFrontDto['status'];
  orders: { kind: FrontMissionKind; done: boolean }[];
};
function useFeed<T>(path: string) {
  const [rows, setRows] = useState<T[]>();
  useEffect(() => {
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
export function FrontOverview() {
  const targets = useFeed<Target>('overview');
  if (!targets) return null;
  if (!targets.length) return <FrontTourButton />;
  return (
    <section
      data-tutorial="front-overview"
      className="rounded-lg border border-swu-border bg-swu-surface p-3 text-sm"
    >
      <h2 className="font-bold text-swu-primary">Lagezentrum · Kriegsfront</h2>
      <FrontTourButton
        target={
          targets.find((t) => t.orders.some((o) => !o.done)) ?? targets[0]
        }
      />
      {targets.map((t) => (
        <div key={t.systemId} className="mt-2 border-t border-swu-border pt-2">
          <div className="flex flex-wrap gap-2">
            <Link
              className="font-bold underline"
              to={'/missions?system=' + t.systemId}
            >
              {t.name} · Einsätze
            </Link>
            <Link
              className="underline"
              to={`/starmap?layer=${t.layerId}&x=${t.cx}&y=${t.cy}&front=1`}
            >
              Karte {t.cx} | {t.cy}
            </Link>
          </div>
          <span className={styles[t.status][2]}>
            {styles[t.status][1]} · {t.score > 0 ? '+' : ''}
            {t.score}
          </span>
          {t.orders.map((o) => (
            <div key={o.kind}>
              {o.kind === 'SCAN' ? 'Aufklärung' : 'Versorgung'} ·{' '}
              {o.done ? 'abgeschlossen' : 'offen'}
            </div>
          ))}
        </div>
      ))}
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
