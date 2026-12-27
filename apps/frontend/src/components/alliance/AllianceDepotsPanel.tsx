import { PlayerName } from '../PlayerName';
import { useState } from 'react';
import {
  AlliancePermission,
  grantsAlliancePermission,
  type AllianceDepotDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

export function AllianceDepotsPanel({
  allianceId,
  permissions,
}: {
  allianceId: number;
  /** The viewer's held rights; null without membership. */
  permissions: AlliancePermission[] | null;
}) {
  const [depots, setDepots] = useState<AllianceDepotDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const allowed = grantsAlliancePermission(
    permissions ?? [],
    AlliancePermission.VIEW_ALLIANCE_STORAGE,
  );
  useLiveEffect((background) => {
    let current = true;
    if (!background) setDepots(null);
    setError(null);
    if (allowed)
      void api
        .get<AllianceDepotDto[]>(`/alliances/${allianceId}/depots`)
        .then((result) => {
          if (current) setDepots(result);
        })
        .catch((reason: unknown) => {
          if (current)
            setError(
              reason instanceof Error
                ? reason.message
                : t('Allianzdepots konnten nicht geladen werden'),
            );
        });
    return () => {
      current = false;
    };
  }, [allianceId, allowed, refresh]);
  if (!allowed) return null;
  return (
    <section className="space-y-2 border border-swu-border bg-swu-surface p-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-swu-primary">{t('Allianzdepots')}</h2>
        <button
          type="button"
          className="text-xs text-swu-primary"
          onClick={() => setRefresh((value) => value + 1)}
        >
          {t('Depots aktualisieren')}
        </button>
      </div>
      {depots?.length === 0 && (
        <p className="text-swu-muted">{t('Keine Depotstationen zugeordnet.')}</p>
      )}
      {depots?.map((depot) => (
        <article
          key={depot.stationId}
          className="border-t border-swu-border pt-2"
        >
          <h3 className="font-bold">{depot.name}</h3>
          <p>
            {t('Besitzer:')}{' '}<PlayerName name={depot.owner.name} />
          </p>
          <p>{t('Standort: {{locationLabel}}', { locationLabel: depot.locationLabel })}</p>
          <p>
            {t('Lager: {{cargoUsed}} / {{cargoMax}}', { cargoUsed: depot.cargoUsed, cargoMax: depot.cargoMax })}
          </p>
          {depot.cargo.length ? (
            <ul className="text-xs">
              {depot.cargo.map((item) => (
                <li key={item.commodityId}>
                  {item.name}: {item.amount}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-swu-muted">{t('Lager ist leer.')}</p>
          )}
        </article>
      ))}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
