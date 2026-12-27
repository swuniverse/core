import { useState } from 'react';
import type { StationUplinkDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { ShipName } from '../ShipName';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

export function StationUplinkPanel({
  shipId,
  refreshKey,
  onUpdate,
}: {
  shipId: number;
  refreshKey: string;
  onUpdate: () => void;
}) {
  const [uplink, setUplink] = useState<StationUplinkDto | null>(null);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const [loadError, setLoadError] = useState<string | null>(null);
  const refresh = () =>
    api.get<StationUplinkDto>(`/spacecraft/${shipId}/uplink`).then(setUplink);
  useLiveEffect(() => {
    let cancelled = false;
    void api
      .get<StationUplinkDto>(`/spacecraft/${shipId}/uplink`)
      .then((data) => {
        if (!cancelled) setUplink(data);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setLoadError(err instanceof Error ? err.message : t('Uplink-Daten fehlen'));
      });
    return () => {
      cancelled = true;
    };
  }, [shipId, refreshKey]);
  async function toggle() {
    if (!uplink) return;
    setPending(true);
    setError(null);
    try {
      await api.patch(`/spacecraft/${shipId}/systems/UPLINK`, {
        active: !uplink.system.active,
      });
      await refresh();
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t('Uplink konnte nicht geschaltet werden'),
      );
    } finally {
      setPending(false);
    }
  }
  if (!uplink) return loadError ? <p role="alert">{loadError}</p> : null;
  return (
    <section
      aria-label={t('Kooperationsuplink')}
      className="border-b border-swu-border p-2 text-xs text-swu-primary"
    >
      <div>
        {t('Kooperationsuplink · {{value}} · {{integrity}}% · 5 Energie/Tick', { value: uplink.system.active ? t('aktiv') : t('inaktiv'), integrity: uplink.system.integrity })}
      </div>
      <div>
        {t('Eigene Crew: {{ownCrew}}/{{crewRequired}} · Fremdspielerplätze: {{total}}/{{capacity}}', { ownCrew: uplink.ownCrew, crewRequired: uplink.crewRequired, total: uplink.guests.length, capacity: uplink.capacity })}
      </div>
      <button
        type="button"
        disabled={
          pending ||
          (!uplink.system.active &&
            (uplink.system.integrity <= 0 || !!uplink.activationReason))
        }
        onClick={() => void toggle()}
        className="text-swu-accent disabled:opacity-40"
      >
        {t('Kooperationsuplink {{value}}', { value: uplink.system.active ? t('deaktivieren') : t('aktivieren') })}
      </button>
      {!uplink.system.active && uplink.activationReason && (
        <p>{uplink.activationReason}</p>
      )}
      {uplink.guests.map((guest) => (
        <div key={guest.id}>
          <ShipName name={guest.name} /> · {guest.ownerName}
        </div>
      ))}
    </section>
  );
}
