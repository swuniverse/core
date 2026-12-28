import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  SpacecraftDetailDto,
  SpacecraftDockResultDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { dockResultText } from './DockResult';
import { TransferDialog } from './TransferDialog';
import { TradePostEntry } from '../trade/TradePostEntry';
import { ShipName } from '../ShipName';
import { HoverIcon } from '../HoverIcon';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { useToastSetter } from '../Toast';
import { shipImage } from '../../lib/assets';
import { Dialog } from './FieldContextPanel';
import { Bar } from './FleetStatusPanel';
import { DockingPrivilegesPanel } from './DockingPrivilegesPanel';
import { MANAGING_ROLES, StationShipManagementPanel } from './StationShipManagementPanel';
import { REPAIRING_ROLES } from './StationRepairPanel';
import { t } from '../../lib/i18n';

type DockedShip = NonNullable<SpacecraftDetailDto['dockedShips']>[number];

type DockingPanelProps = {
  ship: SpacecraftDetailDto;
  onChanged: () => Promise<void> | void;
};

/** Undocking controls: a docked ship leaves its station, a station releases its ships. */
export function DockingPanel({ ship, onChanged }: DockingPanelProps) {
  const showResult = useToastSetter('info');
  const setError = useToastSetter('error');
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<{
    target: { id: number; name: string };
    direction: 'TO_TARGET' | 'FROM_TARGET';
  } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'list' | 'dock' | 'manage' | null>(null);

  async function run(path: string) {
    setBusy(true);
    setError(null);
    try {
      showResult(dockResultText(await api.post<SpacecraftDockResultDto>(path, {})));
      await onChanged();
    } catch (reason: unknown) {
      setError(
        reason instanceof Error ? reason.message : t('Abdocken fehlgeschlagen'),
      );
    } finally {
      setBusy(false);
    }
  }

  const isStation = ship.kind === 'STATION';
  const docked = ship.dockedShips ?? [];
  if (!isStation && ship.dockedAtId == null) return null;

  const undockButton = (entry: DockedShip) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => void run(`/spacecraft/${ship.id}/docked/${entry.id}/undock`)}
      title={t('{{name}} abdocken', { name: stripShipNameBbCode(entry.name) })}
      aria-label={t('{{name}} abdocken', { name: stripShipNameBbCode(entry.name) })}
      className="group disabled:opacity-40"
    >
      <HoverIcon src="/assets/buttons/dock2.png" hoverSrc="/assets/buttons/dock1.png" />
    </button>
  );
  const beamButtons = (entry: DockedShip) => (
    <>
      <button
        type="button"
        onClick={() => setTransfer({ target: entry, direction: 'TO_TARGET' })}
        title={t('Fracht an {{name}} übergeben', { name: stripShipNameBbCode(entry.name) })}
        className="group"
      >
        <HoverIcon
          src="/assets/buttons/b_down1.png"
          hoverSrc="/assets/buttons/b_down2.png"
          className="size-4"
        />
        <span className="sr-only">{t('Fracht an {{name}} übergeben', { name: stripShipNameBbCode(entry.name) })}</span>
      </button>
      <button
        type="button"
        onClick={() => setTransfer({ target: entry, direction: 'FROM_TARGET' })}
        title={t('Fracht von {{name}} übernehmen', { name: stripShipNameBbCode(entry.name) })}
        className="group"
      >
        <HoverIcon
          src="/assets/buttons/b_up1.png"
          hoverSrc="/assets/buttons/b_up2.png"
          className="size-4"
        />
        <span className="sr-only">{t('Fracht von {{name}} übernehmen', { name: stripShipNameBbCode(entry.name) })}</span>
      </button>
    </>
  );
  const undockAll = docked.length > 0 && (
    <button
      type="button"
      disabled={busy}
      onClick={() => void run(`/spacecraft/${ship.id}/docked/undock-all`)}
      className="border border-swu-border px-2 py-0.5 font-normal disabled:opacity-40"
    >
      {t('Alle abdocken')}
    </button>
  );
  // STU FIRST_MANAGE_SHIP; SWU prefers the owner's own ships (ticket sc-AUD-32).
  const selected =
    docked.find((entry) => entry.id === selectedId) ??
    docked.find((entry) => entry.owned) ??
    docked[0];
  const role = ship.stationRole ?? '';

  return (
    <section data-tutorial="ship-docking" className="mt-2 border border-swu-border bg-swu-surface text-xs">
      <header className="border-b border-swu-border bg-black/30 px-3 py-2">
        <h2 className="font-bold text-swu-primary">
          {isStation ? (
            <>
              {t('Angedockte Schiffe (')}
              <span className={docked.length === (ship.dockCapacity ?? 0) ? 'text-red-500' : ''}>
                {docked.length}/{ship.dockCapacity ?? 0}
              </span>
              )
            </>
          ) : (
            t('Angedockt')
          )}
        </h2>
      </header>
      {isStation ? (
        <div className="space-y-2 px-3 py-2">
          {selected ? (
            // STU colony/component/shipSelector.twig
            <div className="border border-swu-border/60" aria-label={t('Gewähltes Schiff')}>
              <div className="bg-black/30 px-2 py-1">
                <Link to={`/spacecraft/${selected.id}`} className="text-swu-primary">
                  <ShipName name={selected.name} />
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-2 p-1">
                {undockButton(selected)}
                <img
                  src={shipImage(selected.shipClassId, selected.shipClassKey)}
                  alt={selected.shipClassName ?? ''}
                  className="h-10 w-24 object-contain"
                />
                <div className="grid min-w-40 flex-1 grid-cols-3 gap-1">
                  <Bar icon="modul_1.png" label={t('Hülle')} color="bg-green-500" current={selected.hull} max={selected.hullMax} />
                  <Bar icon="modul_2.png" label={t('Schilde')} color="bg-blue-600" current={selected.shields ?? 0} max={selected.shieldsMax ?? 0} />
                  <Bar icon="modul_8.png" label={t('Energie')} color="bg-yellow-400" current={selected.energy ?? 0} max={selected.energyMax ?? 0} />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-center text-swu-muted">{t('Keine Schiffe angedockt')}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {selected && (
              <>
                {beamButtons(selected)}
                <button
                  type="button"
                  onClick={() => setDialog('list')}
                  title={t('Schiffsliste aufklappen')}
                  aria-label={t('Schiffsliste aufklappen')}
                >
                  <img src="/assets/buttons/fleet.png" alt="" className="inline size-4" />
                </button>
                {MANAGING_ROLES.includes(role) && (
                  <button type="button" onClick={() => setDialog('manage')} className="ml-6 text-swu-primary underline">
                    {t('Management')}
                  </button>
                )}
                {REPAIRING_ROLES.includes(role) && (
                  <button
                    type="button"
                    onClick={() =>
                      document
                        .getElementById('station-repair')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="text-swu-primary underline"
                  >
                    {t('Reparatur')}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setDialog('dock')}
              title={t('Dockkontrolle bearbeiten')}
              className="group ml-auto inline-flex items-center gap-1"
            >
              <HoverIcon src="/assets/buttons/dock1.png" hoverSrc="/assets/buttons/dock2.png" className="size-4" />
              {t('Dockkontrolle')}
            </button>
          </div>
          {dialog === 'list' && (
            <Dialog title={t('Angedockte Schiffe')} label={t('Schiffsliste')} onClose={() => setDialog(null)}>
              <div className="mb-2 text-right">{undockAll}</div>
              <ul>
                {docked.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 border-b border-swu-border/50 py-2 last:border-0"
                  >
                    {/* STU shipSelectorChoose: picking a ship in the list selects it. */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(entry.id);
                        setDialog(null);
                      }}
                      title={t('Auswählen')}
                      className="text-left text-swu-primary"
                    >
                      <ShipName name={entry.name} />
                    </button>
                    <span className="flex items-center gap-2">
                      {entry.shipClassName}{' '}{t('· Hülle {{hull}}/{{hullMax}}', { hull: entry.hull, hullMax: entry.hullMax })}
                      {undockButton(entry)}
                      {beamButtons(entry)}
                    </span>
                  </li>
                ))}
              </ul>
            </Dialog>
          )}
          {dialog === 'dock' && (
            <Dialog title={t('Dockkontrolle')} label={t('Dockkontrolle')} onClose={() => setDialog(null)}>
              {undockAll}
              <DockingPrivilegesPanel stationId={ship.id} />
            </Dialog>
          )}
          {dialog === 'manage' && (
            <Dialog title={t('Schiffsmanagement')} label={t('Schiffsmanagement')} onClose={() => setDialog(null)}>
              <StationShipManagementPanel ship={ship} />
            </Dialog>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1 px-3 py-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(`/spacecraft/${ship.id}/undock`)}
            title={t('Abdocken')}
            aria-label={t('Abdocken')}
            className="group disabled:opacity-40"
          >
            <HoverIcon
              src="/assets/buttons/dock2.png"
              hoverSrc="/assets/buttons/dock1.png"
              className="size-5"
            />
          </button>
          {ship.dockedAtOwned && (
            <Link
              to={`/spacecraft/${ship.dockedAtId}`}
              title={t('Zu Station wechseln')}
              aria-label={t('Zu Station wechseln')}
              className="group"
            >
              <HoverIcon
                src="/assets/buttons/pmnavlet_7_0.png"
                hoverSrc="/assets/buttons/pmnavlet_7_1.png"
                className="h-5 w-auto"
              />
            </Link>
          )}
          {ship.dockedAtId != null && (
            <TradePostEntry
              key={ship.dockedAtId}
              shipId={ship.id}
              onTransfer={() => void onChanged()}
            />
          )}
        </div>
      )}
      {transfer && (
        <TransferDialog
          shipId={ship.id}
          targetShipId={transfer.target.id}
          targetName={stripShipNameBbCode(transfer.target.name)}
          direction={transfer.direction}
          onClose={() => setTransfer(null)}
          onTransfer={() => void onChanged()}
        />
      )}
    </section>
  );
}
