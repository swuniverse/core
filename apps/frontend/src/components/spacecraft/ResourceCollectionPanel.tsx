import { useState } from 'react';
import type { ResourceCollectionDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

export function ResourceCollectionPanel({
  shipId,
  onUpdate,
  refreshKey,
}: {
  shipId: number;
  onUpdate: () => void;
  refreshKey: string;
}) {
  const [data, setData] = useState<ResourceCollectionDto | null>(null);
  const [choice, setChoice] = useState('');
  const setError = useToastSetter('error');
  const [pending, setPending] = useState(false);
  useLiveEffect((background) => {
    let cancelled = false;
    if (!background) setData(null);
    setError(null);
    void api
      .get<ResourceCollectionDto>(`/spacecraft/${shipId}/resource-collection`)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        if (background) return;
        setChoice(
          String(
            result.selectedCommodityId ?? result.options[0]?.commodityId ?? '',
          ),
        );
      })
      .catch((failure: unknown) => {
        if (!cancelled)
          setError(
            failure instanceof Error
              ? failure.message
              : t('Sammeldaten konnten nicht geladen werden'),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [shipId, refreshKey, setError]);
  async function save(stop = false) {
    setPending(true);
    setError(null);
    try {
      const path = `/spacecraft/${shipId}/resource-collection`;
      const result = stop
        ? await api.delete<ResourceCollectionDto>(path)
        : await api.post<ResourceCollectionDto>(path, {
            commodityId: Number(choice),
          });
      setData(result);
      onUpdate();
    } catch (failure: unknown) {
      setError(
        failure instanceof Error ? failure.message : t('Sammeln fehlgeschlagen'),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="border-b border-swu-border p-2 text-xs" open>
      <summary className="font-bold text-swu-primary">
        {t('Ressourcen-Kollektor')}
      </summary>
      <p className="my-1">{t('15 Energie zum Einschalten · 10 Energie je aktivem Tick')}</p>
      {data && (
        <>
          <p role="status">
            {t('{{value}} · {{freeCargo}} Lager frei', { value: data.state === 'GATHER_RESOURCES'
              ? t('Sammelt {{name}}', { name: data.options.find((option) => option.commodityId === data.selectedCommodityId)?.name ?? t('Ressourcen') })
              : t('Sammeln inaktiv'), freeCargo: data.freeCargo })}
          </p>
          <label>
            {t('Ressource')}{' '}
            <select
              className="my-1 rounded bg-swu-bg p-1"
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
              disabled={pending}
            >
              {data.options.map((option) => (
                <option key={option.commodityId} value={option.commodityId}>
                  {t('{{name}} · Vorrat {{stock}}/{{maxStock}}', { name: option.name, stock: option.stock, maxStock: option.maxStock })}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded border border-swu-primary px-2 py-1 disabled:opacity-40"
              disabled={pending || !!data.blockReason || !choice}
              onClick={() => void save()}
            >
              {t('Sammeln')}
            </button>
            {data.selectedCommodityId != null && (
              <button
                type="button"
                className="rounded border border-swu-border px-2 py-1"
                disabled={pending}
                onClick={() => void save(true)}
              >
                {t('Sammeln beenden')}
              </button>
            )}
          </div>
          {data.blockReason && (
            <p className="mt-1 text-swu-muted">{data.blockReason}</p>
          )}
          <p className="mt-1 text-swu-muted">
            {t('Förderung im Tick bis das Lager voll oder der Feldvorrat erschöpft ist. Bewegung beendet das Sammeln.')}
          </p>
        </>
      )}
    </details>
  );
}
