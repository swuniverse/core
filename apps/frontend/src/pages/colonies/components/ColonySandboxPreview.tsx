import { useEffect, useState } from 'react';
import type {
  ColonySandboxMetricsDto,
  ColonySandboxPreviewDto,
} from '@swuniverse/shared';
import { api } from '../../../services/api';
import { formatNumber, formatDelta } from '../../../lib/format';
import { t } from '../../../lib/i18n';

const rows: Array<{
  key: keyof ColonySandboxMetricsDto;
  label: string;
  unit?: string;
}> = [
  { key: 'energyBalance', get label() { return t('Energiebilanz / Tick'); } },
  { key: 'energyProduction', get label() { return t('Energieproduktion / Tick'); } },
  { key: 'energyConsumption', get label() { return t('Energieverbrauch / Tick'); } },
  { key: 'energyMax', get label() { return t('Energiekapazität'); } },
  { key: 'population', get label() { return t('Bevölkerung'); } },
  { key: 'housing', get label() { return t('Wohnraum gesamt'); } },
  { key: 'housingFree', get label() { return t('Wohnraum frei'); } },
  { key: 'workers', get label() { return t('Arbeiter'); } },
  { key: 'freeWorkers', get label() { return t('Freie Arbeiter'); } },
  { key: 'lifeStandard', get label() { return t('Grundversorgung'); } },
  { key: 'lifeStandardPercent', get label() { return t('Grundversorgung (%)'); }, unit: '%' },
];

export function ColonySandboxPreview({
  sandboxId,
  revision,
}: {
  sandboxId: number;
  revision: object;
}) {
  const [preview, setPreview] = useState<ColonySandboxPreviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setError(null);
    void api
      .get<ColonySandboxPreviewDto>(`/colonies/sandboxes/${sandboxId}/preview`)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((cause) => {
        if (!cancelled)
          setError(
            cause instanceof Error
              ? cause.message
              : t('Vorschau konnte nicht geladen werden.'),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [sandboxId, revision, refresh]);

  const cell = 'border-b border-swu-border px-2 py-1 text-right tabular-nums';
  return (
    <section aria-label={t('Sandbox-Bilanz')} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-swu-primary">{t('Kolonie vs. Sandbox')}</h3>
        <button
          type="button"
          className="rounded border border-swu-border px-2 py-1"
          onClick={() => setRefresh((value) => value + 1)}
        >
          {t('Vergleich aktualisieren')}
        </button>
      </div>
      <p className="text-swu-muted">
        {t('Bilanz der aktiven Gebäude pro Tick. Differenz = Sandbox minus Kolonie.')}
      </p>
      {error ? (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      ) : !preview ? (
        <p role="status">{t('Vorschau wird geladen...')}</p>
      ) : (
        <>
          <p className="text-swu-muted">
            {t('Quellkolonie: {{sourceColonyName}}', { sourceColonyName: preview.sourceColonyName })}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <caption className="sr-only">
                {t('Kennzahlen und Produktion im Vergleich')}
              </caption>
              <thead>
                <tr>
                  <th className="px-2 py-1 text-left" scope="col">
                    {t('Kennzahl')}
                  </th>
                  <th className={cell} scope="col">
                    {t('Kolonie')}
                  </th>
                  <th className={cell} scope="col">
                    {t('Sandbox')}
                  </th>
                  <th className={cell} scope="col">
                    {t('Differenz')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ key, label, unit }) => (
                  <tr key={key}>
                    <th
                      scope="row"
                      className="border-b border-swu-border px-2 py-1 text-left font-normal"
                    >
                      {label}
                    </th>
                    <td className={cell}>
                      {formatNumber(preview.colony[key])}
                      {unit && ` ${unit}`}
                    </td>
                    <td className={cell}>
                      {formatNumber(preview.sandbox[key])}
                      {unit && ` ${unit}`}
                    </td>
                    <td className={cell}>
                      {formatDelta(preview.difference[key])}
                      {unit === '%' && ' PP'}
                    </td>
                  </tr>
                ))}
                {(['WARE', 'EFFECT', 'DEPOSIT'] as const).map((kind) => {
                  const entries = preview.production.filter(
                    (entry) => entry.kind === kind,
                  );
                  if (!entries.length) return null;
                  return entries.map((entry, index) => (
                    <tr key={entry.commodityId}>
                      <th
                        scope="row"
                        className="border-b border-swu-border px-2 py-1 text-left font-normal"
                      >
                        {index === 0 && (
                          <span className="block font-bold text-swu-muted">
                            {kind === 'WARE'
                              ? t('Waren / Tick')
                              : kind === 'EFFECT'
                                ? t('Effekte / Tick')
                                : t('Vorkommen / Tick')}
                          </span>
                        )}
                        {entry.name}
                      </th>
                      <td className={cell}>
                        {formatNumber(entry.colony)}
                      </td>
                      <td className={cell}>{formatNumber(entry.sandbox)}</td>
                      <td className={cell}>
                        {formatDelta(entry.difference)}
                      </td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
