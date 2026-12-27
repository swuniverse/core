import { useCallback, useState } from 'react';
import {
  WsEventType,
  type DatabaseAwardCategory,
  type DatabaseCategoryProgressDto,
} from '@swuniverse/shared';
import { useSocket } from '../../hooks/use-socket';
import { api } from '../../services/api';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const LABELS: Record<DatabaseAwardCategory, string> = {
  get SHIP_HULLS() { return t('Schiffsrümpfe'); },
  get SHIP_HULLS_OLDTIMER() { return t('Oldtimer-Rümpfe'); },
  get PLANET_TYPES() { return t('Planetentypen'); },
  get SYSTEM_TYPES() { return t('Sternensystemtypen'); },
  get SYSTEMS() { return t('Sternensysteme'); },
  get TRADE_POSTS() { return t('Handelsposten'); },
};

/**
 * Discovery progress per database category from the backend contract; star
 * systems per known layer. Nothing is counted here.
 */
export function DatabaseProgress() {
  const [rows, setRows] = useState<DatabaseCategoryProgressDto[] | null>(null);
  const load = useCallback(() => {
    void api
      .get<DatabaseCategoryProgressDto[]>('/database/category-progress')
      .then(setRows)
      .catch(() => setRows([]));
  }, []);
  useLiveEffect(load, [load]);
  useSocket(WsEventType.DATABASE_ENTRY_DISCOVERED, load);
  useSocket(WsEventType.AWARD_GRANTED, load);

  const visible = rows?.filter((row) => row.category !== 'SHIP_HULLS_OLDTIMER');
  if (!visible?.length) return null;
  return (
    <section aria-label={t('Entdeckungsfortschritt')} className="max-w-5xl border border-swu-border bg-black/30">
      <h2 className="border-b border-swu-border px-2 py-1 text-center text-sm font-bold text-swu-primary">
        {t('Entdeckungsfortschritt')}
      </h2>
      <ul className="grid gap-x-4 p-2 text-sm sm:grid-cols-2">
        {visible.map((row) => (
          <li key={`${row.category}:${row.layerId ?? ''}`} className="flex justify-between gap-2 px-1 py-0.5">
            <span className="text-swu-text">
              {LABELS[row.category]}
              {row.category === 'SYSTEMS' && row.layerName ? ` · ${row.layerName}` : ''}
            </span>
            <span className={row.completed ? 'text-swu-positive' : 'text-swu-muted'}>
              {t('{{discovered}} / {{total}} entdeckt', { discovered: row.discovered, total: row.total })}
              {row.awarded && <span className="ml-1" title={t('Award erhalten')}>★</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
