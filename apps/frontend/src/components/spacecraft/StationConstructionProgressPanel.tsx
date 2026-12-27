import { useEffect, useState } from 'react';
import type { StationConstructionProgressDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { t } from '../../lib/i18n';

/** STU `control_right.twig` "Baufortschritt" for a station under construction. */
export function StationConstructionProgressPanel({
  stationId,
  refreshKey,
}: {
  stationId: number;
  /** Changes whenever the ship view reloads, so the tick progress follows it. */
  refreshKey?: unknown;
}) {
  const [progress, setProgress] = useState<StationConstructionProgressDto | null>(null);

  useEffect(() => {
    let current = true;
    api
      .get<StationConstructionProgressDto>(`/spacecraft/${stationId}/construction/progress`, {
        cache: 'no-store',
      })
      .then((data) => {
        if (current) setProgress(data);
      })
      .catch(() => {
        if (current) setProgress(null);
      });
    return () => {
      current = false;
    };
  }, [stationId, refreshKey]);

  if (!progress) return null;
  return (
    <table className="w-full border border-swu-border bg-swu-surface text-xs">
      <thead>
        <tr>
          <th colSpan={2} className="px-2 py-1 text-left font-bold text-swu-primary">
            <img src="/assets/buttons/rep2.png" alt="" className="mr-1 inline h-5" />
            {t('Baufortschritt')}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="w-[70%] px-2">{t('Verbleibende Ticks:')}</td>
          <td className="text-center">{progress.remainingTicks}</td>
        </tr>
        <tr>
          <td className="px-2">{t('Benötigte angedockte Arbeitsdroiden:')}</td>
          <td
            className={`text-center ${progress.workbees.sufficient ? 'text-emerald-300' : 'text-red-300'}`}
          >
            {progress.workbees.docked}/{progress.workbees.required}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
