import type { SpacecraftDetailDto } from '@swuniverse/shared';
import { OrbitalManagementPanel } from '../../pages/colonies/components/OrbitalManagementPanel';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { t } from '../../lib/i18n';

export const MANAGING_ROLES = ['OUTPOST', 'BASE'];

/** Station ship management: supply of docked ships (STU `SHOW_SPACECRAFT_MANAGEMENT`). */
export function StationShipManagementPanel({ ship }: { ship: SpacecraftDetailDto }) {
  const setMessage = useToastSetter('info');
  const setError = useToastSetter('error');

  if (ship.kind !== 'STATION' || !MANAGING_ROLES.includes(ship.stationRole ?? '')) {
    return null;
  }

  return (
    <div className="mt-2">
      <OrbitalManagementPanel
        endpoint={`/spacecraft/${ship.id}/ship-management`}
        title={t('Schiffsmanagement')}
        sourceLabel={t('Stationsenergie')}
        shuttleDepotLabel={t('Station')}
        onTransferShuttles={async (shipId, items) => {
          setError(null);
          try {
            const result = await api.post<{ message: string }>(
              `/spacecraft/${ship.id}/ship-management/${shipId}/shuttles`,
              { items },
            );
            setMessage(result.message);
          } catch (reason: unknown) {
            setError(reason instanceof Error ? reason.message : t('Shuttle-Transfer fehlgeschlagen'));
          }
        }}
      />
    </div>
  );
}
