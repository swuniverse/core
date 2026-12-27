import { useCallback, useState } from 'react';
import { stripShipNameBbCode, type ShipHangarDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

/** Ship hangar: capacity, the ships inside and a launch button for each. Taking ships in happens in the NBS list. */
export function ShipHangarRow({
  shipId,
  refreshKey,
  onUpdate,
}: {
  shipId: number;
  refreshKey: string;
  onUpdate: () => void;
}) {
  const [data, setData] = useState<ShipHangarDto | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const setError = useToastSetter('error');

  const load = useCallback(async () => {
    try {
      setData(await api.get<ShipHangarDto>(`/spacecraft/${shipId}/hangar`));
    } catch {
      setData(null);
    }
  }, [shipId]);

  useLiveEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (!data || data.hangarModules < 1) return null;

  async function launch(targetId: number) {
    setPendingId(targetId);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/hangar/launch`, { targetId });
      await load();
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Start fehlgeschlagen'));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="border-b border-swu-border px-2 py-1.5 text-swu-primary">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{t('Schiffshangar')}</span>
        <span className="text-swu-muted" title={t('Belegte und gesamte Hangarpunkte')}>
          {t('{{used}} / {{capacity}} Punkte', { used: data.used, capacity: data.capacity })}
        </span>
        <span className="ml-auto text-swu-muted" title={t('Freie Crew-Plätze für getragene Schiffe')}>
          {t('{{crewFree}} Crew-Plätze frei', { crewFree: data.crewFree })}
        </span>
      </div>
      {data.carried.length === 0 ? (
        <p className="mt-1 text-swu-muted">{t('Keine Schiffe im Hangar.')}</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {data.carried.map((ship) => (
            <li key={ship.id} className="flex flex-wrap items-center gap-2">
              <span>{stripShipNameBbCode(ship.name)}</span>
              <span className="text-swu-muted">
                {t('Hülle {{hull}}/{{hullMax}} · {{points}} Pkt · Crew {{crew}}', { hull: ship.hull, hullMax: ship.hullMax, points: ship.points, crew: ship.crew })}
              </span>
              <button
                type="button"
                disabled={pendingId != null || ship.blockReason != null}
                title={ship.blockReason ?? t('{{launchEnergy}} Energie · {{launchHypermatter}} Hypermaterie', { launchEnergy: data.launchEnergy, launchHypermatter: data.launchHypermatter })}
                onClick={() => void launch(ship.id)}
                className="ml-auto border border-swu-border px-2 py-0.5 hover:bg-white/5 disabled:opacity-40"
              >
                {t('Starten')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
