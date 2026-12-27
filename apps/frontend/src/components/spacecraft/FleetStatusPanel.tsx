import { useEffect, useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { Link } from 'react-router-dom';
import type { SpacecraftListDto } from '@swuniverse/shared';
import { shipImage } from '../../lib/assets';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { ShipStorageTooltip } from './ShipStoragePanel';
import { SYSTEM_ASSETS } from './ShipControlCenter';
import { systemIntegrityBorder } from './ShipHeaderTable';
import { SHIP_SYSTEM_PRESENTATION } from './ship-system-presentation';
import { t } from '../../lib/i18n';

/** STU `control_right.twig` macro `fleetInfo`. */
export function FleetStatusPanel({
  shipId,
  fleetId,
  fleetLeaderId,
  fleetIsFixed,
  refreshKey,
  onUpdate,
}: {
  shipId: number;
  fleetId: number | null;
  fleetLeaderId: number | null;
  fleetIsFixed: boolean;
  refreshKey: number;
  onUpdate: () => void;
}) {
  const isLeader = fleetId != null && fleetLeaderId === shipId;
  const [members, setMembers] = useState<SpacecraftListDto[]>([]);
  const setError = useToastSetter('error');

  useEffect(() => {
    if (!isLeader) return;
    let alive = true;
    void api
      .get<SpacecraftListDto[]>('/spacecraft')
      .then((ships) => {
        if (alive)
          setMembers(
            ships.filter(
              (ship) => ship.fleetId === fleetId && ship.id !== shipId,
            ),
          );
      })
      .catch(() => alive && setMembers([]));
    return () => {
      alive = false;
    };
  }, [isLeader, fleetId, shipId, refreshKey]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : t('Flottenaktion fehlgeschlagen'),
      );
    }
  }

  if (fleetId == null) return null;
  const heading =
    'flex items-center gap-1 border-b border-swu-border/60 pb-1 font-bold text-swu-primary';
  if (!isLeader) {
    return (
      <section className="rounded-lg border border-swu-border bg-swu-surface p-3 text-xs">
        {fleetLeaderId != null && (
          <Link
            to={`/spacecraft/${fleetLeaderId}`}
            className={`${heading} border-b-0 pb-0 hover:text-swu-accent`}
          >
            <img src="/assets/buttons/fleet.png" alt="" aria-hidden="true" />
            {t('zum Führungsschiff wechseln')}
          </Link>
        )}
      </section>
    );
  }
  // STU: the status block needs more ships than the leader.
  if (members.length === 0) return null;
  return (
    <section
      aria-labelledby="fleet-status-heading"
      className="rounded-lg border border-swu-border bg-swu-surface p-3 text-xs"
    >
      <h3 id="fleet-status-heading" className={heading}>
        <img src="/assets/buttons/fleet.png" alt="" aria-hidden="true" />
        <span className="flex-1">{t('Flottenstatus')}</span>
        <label
          className="flex items-center gap-1 font-normal"
          title={t('Schiffe gehen nicht verloren')}
        >
          <input
            type="checkbox"
            checked={fleetIsFixed}
            onChange={() =>
              void run(() =>
                api.patch(`/spacecraft/fleets/${fleetId}/fixation`, {}),
              )
            }
          />
          {t('fixiert')}
          <img
            src="/assets/buttons/info2.png"
            alt=""
            aria-hidden="true"
            className="size-4"
          />
        </label>
      </h3>
      <ul className="divide-y divide-swu-border/60">
        {members.map((member) => (
          <li key={member.id} className="flex items-center gap-2 py-1">
            <span className="w-20 shrink-0 bg-black">
              <ShipStorageTooltip
                shipId={member.id}
                shipName={member.name}
                imageSrc={shipImage(member.shipClassId, member.shipClassKey)}
                cargoMax={member.cargoMax}
                to={`/spacecraft/${member.id}`}
              />
            </span>
            {/* STU fleetInfo: four equal boxes, empty when the system is missing. */}
            <div className="grid flex-1 grid-cols-4 gap-1">
              <Bar
                icon="modul_1.png"
                label={t('Hülle')}
                color="bg-green-500"
                current={member.hull}
                max={member.hullMax}
              />
              <Bar
                icon="modul_2.png"
                label={t('Schilde')}
                color="bg-blue-600"
                current={member.shields}
                max={member.shieldsMax}
              />
              <Bar
                icon="modul_8.png"
                label={t('Energie')}
                color="bg-yellow-400"
                current={member.energy}
                max={member.energyMax}
              />
              <Bar
                icon="modul_11.png"
                label={t('Hyperantrieb')}
                color="bg-sky-400"
                current={member.warpdrive}
                max={member.warpdriveMax}
              />
            </div>
            {/* STU fleetInfo: icons of damaged systems with their integrity. */}
            {(member.damagedSystems ?? []).length > 0 && (
              <span className="flex flex-wrap gap-0.5" role="group" aria-label={t('Beschädigte Systeme')}>
                {member.damagedSystems!.map(({ key, integrity }) => {
                  const label = SHIP_SYSTEM_PRESENTATION.get(key)?.label ?? key;
                  return (
                    <img
                      key={key}
                      src={`/assets/system/${SYSTEM_ASSETS[key] ?? '1.png'}`}
                      alt={label}
                      title={`${label}: ${integrity}%`}
                      className={`box-content size-5 border ${systemIntegrityBorder(integrity)}`}
                    />
                  );
                })}
              </span>
            )}
            <button
              type="button"
              aria-label={t('Flottenführung an {{name}} übergeben', { name: stripShipNameBbCode(member.name) })}
              title={t('Flottenführung wechseln')}
              onClick={() =>
                void run(() =>
                  api.patch(`/spacecraft/fleets/${fleetId}/leader`, {
                    leaderId: member.id,
                  }),
                )
              }
            >
              <img
                src="/assets/buttons/fl_flag1.png"
                alt=""
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Bar({
  icon,
  label,
  color,
  current,
  max,
}: {
  icon: string;
  label: string;
  color: string;
  current: number;
  max: number;
}) {
  const box =
    'flex items-center gap-1 border border-swu-border/60 bg-black/30 p-1';
  if (max <= 0) return <span className={box} />;
  const percent = Math.round((current / max) * 100);
  return (
    <span className={box} title={`${label}: ${current}/${max}`}>
      <img src={`/assets/buttons/${icon}`} alt={label} className="size-4" />
      <span
        className="h-2 flex-1 bg-gray-500"
        role="meter"
        aria-label={label}
        aria-valuenow={current}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <span
          className={`block h-full ${color}`}
          style={{ width: `${percent}%` }}
        />
      </span>
    </span>
  );
}
