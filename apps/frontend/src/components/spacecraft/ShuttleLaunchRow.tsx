import { useState } from 'react';
import type { ShuttleManagementDto } from '@swuniverse/shared';
import { commodityImage } from '../../lib/assets';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const entryId = (item: ShuttleManagementDto['stored'][number]) => item.landedKey ?? String(item.commodityId);

/** STU control_mid.twig shuttle row: only with stored shuttles on a shuttle ramp. */
export function ShuttleLaunchRow({
  shipId,
  refreshKey,
  onUpdate,
}: {
  shipId: number;
  refreshKey: string;
  onUpdate: () => void;
}) {
  const [data, setData] = useState<ShuttleManagementDto | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const setError = useToastSetter('error');
  const [pending, setPending] = useState(false);

  useLiveEffect(() => {
    let cancelled = false;
    setError(null);
    void api
      .get<ShuttleManagementDto>(`/spacecraft/${shipId}/shuttles`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shipId, refreshKey, setError]);

  const stored = data?.stored ?? [];
  if (!stored.length) return null;
  const selected =
    stored.find((item) => entryId(item) === selectedId) ?? stored[0];

  async function launch() {
    setPending(true);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/shuttles/launch`, {
        commodityId: selected.commodityId,
        landedKey: selected.landedKey,
      });
      setData(await api.get<ShuttleManagementDto>(`/spacecraft/${shipId}/shuttles`));
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Shuttle-Start fehlgeschlagen'));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="border-b border-swu-border px-2 py-1.5 text-swu-primary">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('Shuttle')}
          value={entryId(selected)}
          onChange={(event) => setSelectedId(event.target.value)}
          className="border border-swu-border bg-swu-bg px-1 py-0.5"
        >
          {stored.map((item) => (
            <option key={entryId(item)} value={entryId(item)}>
              {item.landedKey ? item.name : `${item.name} (${item.amount})`}
            </option>
          ))}
        </select>
        <img src={commodityImage(selected.commodityId)} alt="" className="size-5" />
        <button
          type="button"
          disabled={pending}
          title={
            selected.blockReason ??
            t('{{energyCost}} Energie · {{crewRequired}} freie Crew', { energyCost: selected.energyCost, crewRequired: selected.crewRequired })
          }
          onClick={() => void launch()}
          className="border border-swu-border px-2 py-0.5 hover:bg-white/5 disabled:opacity-40"
        >
          {t('Shuttle starten')}
        </button>
        <span className="ml-auto text-swu-muted">
          {data?.storedCount} / {data?.capacity}{' '}{t('geladen')}
        </span>
      </div>
    </div>
  );
}
