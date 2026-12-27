import { useEffect, useMemo, useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { Link } from 'react-router-dom';
import { shipImage } from '../../../lib/assets';
import { TransferDialog } from '../../../components/spacecraft/TransferDialog';
import type { ColonyDetailV2, CommodityDef } from '../types';
import { OrbitalManagementPanel } from './OrbitalManagementPanel';
import { ShipName } from '../../../components/ShipName';
import { t } from '../../../lib/i18n';

type OrbitShip = ColonyDetailV2['orbitShips'][number];
type ForeignOrbitShip = NonNullable<ColonyDetailV2['foreignOrbitShips']>[number];
type OrbitEntry =
  | { foreign: false; id: number; ship: OrbitShip }
  | { foreign: true; id: number; ship: ForeignOrbitShip };


type PanelOrbitProps = {
  colonyId: number;
  orbitShips: ColonyDetailV2['orbitShips'];
  foreignOrbitShips?: ColonyDetailV2['foreignOrbitShips'];
  orbitBlockers?: ColonyDetailV2['orbitBlockers'];
  inventory?: ColonyDetailV2['inventory'];
  commodityMap: Record<number, CommodityDef>;
  isBlockaded?: boolean;
  onDisassembleShip: (shipId: number) => Promise<void> | void;
  onDefendShip: (shipId: number) => Promise<void> | void;
  onBlockadeShip: (shipId: number) => Promise<void> | void;
  onClearOrbitOrder: (shipId: number) => Promise<void> | void;
  onTransferShuttles: (
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ) => Promise<void> | void;
  compact?: boolean;
  onOpenManagement?: () => void;
  showHeading?: boolean;
  showManagementButton?: boolean;
};

export function PanelOrbit({
  colonyId,
  orbitShips,
  foreignOrbitShips = [],
  onDisassembleShip,
  onDefendShip,
  onBlockadeShip,
  onClearOrbitOrder,
  onTransferShuttles,
  compact = false,
  onOpenManagement,
  showHeading = true,
  showManagementButton = true,
}: PanelOrbitProps) {
  const entries = useMemo<OrbitEntry[]>(
    () => [
      ...orbitShips.map((ship) => ({ foreign: false as const, id: ship.id, ship })),
      ...foreignOrbitShips.map((ship) => ({ foreign: true as const, id: ship.id, ship })),
    ],
    [orbitShips, foreignOrbitShips],
  );
  const [selectedId, setSelectedId] = useState<number | null>(
    entries[0]?.id ?? null,
  );
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [transfer, setTransfer] = useState<'TO_SHIP' | 'TO_COLONY' | null>(
    null,
  );
  const selected =
    entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null;

  useEffect(() => {
    setSelectedId(entries[0]?.id ?? null);
    setSelectorOpen(false);
    setTransfer(null);
  }, [colonyId]);

  useEffect(() => {
    if (!entries.some((entry) => entry.id === selectedId)) {
      setSelectedId(entries[0]?.id ?? null);
      setSelectorOpen(false);
    }
  }, [entries, selectedId]);

  // STU groups by fleet and names the owner of foreign groups.
  const groups = useMemo(() => {
    const result = new Map<string, OrbitEntry[]>();
    for (const entry of entries) {
      const label = entry.foreign
        ? t('{{fleet}} von {{owner}}', {
            fleet:
              entry.ship.fleetName ??
              (entry.ship.fleetId != null
                ? t('Flotte #{{fleetId}}', { fleetId: entry.ship.fleetId })
                : t('Einzelschiffe')),
            owner: entry.ship.ownerName ?? t('Unbekannt'),
          })
        : (entry.ship.orbitGroupLabel ?? t('Einzelschiffe'));
      result.set(label, [...(result.get(label) ?? []), entry]);
    }
    return [...result.entries()];
  }, [entries]);

  return (
    <section className="space-y-2">
      {compact ? (
        !selected ? (
          <div className="border border-swu-border bg-swu-surface p-3 text-xs text-swu-muted">
            {t('Keine Schiffe im Orbit.')}
          </div>
        ) : (
          <div className="border border-swu-border bg-swu-surface text-xs">
            {showHeading && (
              <h3 className="border-b border-swu-border px-3 py-1 text-center font-bold text-swu-primary">
                {t('Schiffe im Orbit')}
              </h3>
            )}
            <OrbitEntryCard entry={selected} openShip />
            {!selected.foreign && selected.ship.canManage && (
              <OrbitShipActions
                ship={selected.ship}
                onDefendShip={onDefendShip}
                onBlockadeShip={onBlockadeShip}
                onClearOrbitOrder={onClearOrbitOrder}
                onDisassembleShip={onDisassembleShip}
              />
            )}
            <div className="flex items-center gap-2 border-t border-swu-border p-2">
              <button
                type="button"
                onClick={() => setTransfer('TO_COLONY')}
                title={t('Von Schiff zur Kolonie entladen')}
              >
                <img
                  src="/assets/buttons/b_down1.png"
                  alt={t('Entladen')}
                  className="size-5"
                />
              </button>
              <button
                type="button"
                onClick={() => setTransfer('TO_SHIP')}
                title={t('Von Kolonie zum Schiff verladen')}
              >
                <img
                  src="/assets/buttons/b_up1.png"
                  alt={t('Verladen')}
                  className="size-5"
                />
              </button>
              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                title={t('Schiffe im Orbit auswählen')}
                className="ml-1 border border-swu-border p-0.5"
              >
                <img
                  src="/assets/buttons/fleet.png"
                  alt={t('Schiffe auswählen')}
                  className="size-5"
                />
              </button>
              {showManagementButton && (
                <button
                  type="button"
                  onClick={onOpenManagement}
                  className="ml-auto border border-swu-accent/60 px-2 py-1 text-swu-accent hover:border-swu-accent"
                >
                  {t('Orbitalmanagement')}
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <OrbitalManagementPanel
          colonyId={colonyId}
          onTransferShuttles={onTransferShuttles}
        />
      )}
      {transfer && selected && (
        <TransferDialog
          shipId={selected.id}
          crewTransfer={!selected.foreign}
          colonyId={colonyId}
          colonyName={t('Kolonie {{colonyId}}', { colonyId })}
          direction={transfer}
          initiator="COLONY"
          onClose={() => setTransfer(null)}
          onTransfer={() => setTransfer(null)}
        />
      )}
      {selectorOpen && (
        <OrbitSelectorDialog
          groups={groups}
          selectedId={selectedId}
          onSelect={(id) => {
            setSelectedId(id);
            setSelectorOpen(false);
          }}
          onClose={() => setSelectorOpen(false)}
        />
      )}
    </section>
  );
}

/** Orbit orders of the fleet and the disassembly entry for an own ship. */
function OrbitShipActions({
  ship,
  onDefendShip,
  onBlockadeShip,
  onClearOrbitOrder,
  onDisassembleShip,
}: {
  ship: OrbitShip;
} & Pick<
  PanelOrbitProps,
  'onDefendShip' | 'onBlockadeShip' | 'onClearOrbitOrder' | 'onDisassembleShip'
>) {
  const button =
    'border border-swu-border px-2 py-0.5 hover:border-swu-accent disabled:opacity-40';
  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-swu-border p-2">
      {ship.orbitAssignment ? (
        <button
          type="button"
          className={button}
          onClick={() => void onClearOrbitOrder(ship.id)}
        >
          {ship.orbitAssignment.mode === 'DEFEND'
            ? t('Verteidigung beenden')
            : t('Blockade beenden')}
        </button>
      ) : (
        <>
          <button
            type="button"
            className={button}
            disabled={!ship.canDefend}
            title={ship.actionBlockers?.defend ?? t('Kolonie verteidigen')}
            onClick={() => void onDefendShip(ship.id)}
          >
            {t('Verteidigen')}
          </button>
          <button
            type="button"
            className={button}
            disabled={!ship.canBlock}
            title={ship.actionBlockers?.block ?? t('Kolonie blockieren')}
            onClick={() => void onBlockadeShip(ship.id)}
          >
            {t('Blockieren')}
          </button>
        </>
      )}
      {ship.canDisassemble && (
        <button
          type="button"
          className="ml-auto border border-red-500/50 px-2 py-0.5 text-red-300"
          onClick={() => {
            if (
              window.confirm(
                t('{{name}} wirklich demontieren? Demontage ist endgültig.', { name: stripShipNameBbCode(ship.name) }),
              )
            )
              void onDisassembleShip(ship.id);
          }}
        >
          {t('Demontieren')}
        </button>
      )}
    </div>
  );
}

function OrbitEntryCard({ entry, openShip }: { entry: OrbitEntry; openShip?: boolean }) {
  if (!entry.foreign)
    return <OrbitShipCard ship={entry.ship} openShip={openShip && entry.ship.canManage} />;
  const ship = entry.ship;
  return (
    <div className="p-2">
      <div className="mb-1 font-bold text-swu-primary">
        <ShipName name={ship.name} />{' '}
        <span className="font-normal text-swu-muted">
          {t('| von {{ownerName}}', { ownerName: ship.ownerName ?? t('Unbekannt') })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <img
          src={shipImage(ship.shipClassId, ship.shipClassKey)}
          alt=""
          className="h-9 w-16 object-contain"
        />
        <span className="text-swu-muted">{ship.shipClassName}</span>
      </div>
    </div>
  );
}

function OrbitShipCard({
  ship,
  selectable,
  onOpen,
  openShip,
}: {
  ship: OrbitShip;
  selectable?: boolean;
  onOpen?: () => void;
  openShip?: boolean;
}) {
  const content = (
    <>
      <div className="mb-1 font-bold text-swu-primary">
        <ShipName name={ship.name} />{' '}
        <span className="font-normal text-swu-muted">
          | {ship.canManage ? t('Eigene Flotte') : t('Fremdes Schiff')}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <img
          src={shipImage(ship.shipClassId, ship.shipClassKey)}
          alt=""
          className="h-9 w-16 object-contain"
        />
        <Status
          label={t('Hülle')}
          value={`${ship.hull}/${ship.hullMax}`}
          tone="text-green-300"
        />
        <Status
          label={t('Schilde')}
          value={`${ship.shields}/${ship.shieldsMax}`}
          tone="text-cyan-300"
        />
        <Status
          label={t('Energie')}
          value={`${ship.energy}/${ship.energyMax}`}
          tone="text-yellow-200"
        />
        <Status
          label={t('Hyperantrieb')}
          value={`${ship.warpdrive}/${ship.warpdriveMax}`}
          tone="text-blue-300"
        />
        <Status
          label={t('Crew')}
          value={`${ship.crew} (${ship.crewRequired ?? 0},${ship.crewMax || 'kA'})`}
          tone="text-swu-primary"
        />
      </div>
    </>
  );
  if (openShip) {
    return (
      <Link
        to={`/spacecraft/${ship.id}`}
        title={t('{{name}} öffnen', { name: stripShipNameBbCode(ship.name) })}
        className="block cursor-pointer p-2 hover:bg-white/5 focus:outline-none focus:ring-1 focus:ring-swu-accent"
      >
        {content}
      </Link>
    );
  }
  return (
    <div
      className={`p-2 ${selectable ? 'cursor-pointer hover:bg-white/5' : ''}`}
      onClick={onOpen}
    >
      {content}
    </div>
  );
}

function Status({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <span className="border border-swu-border bg-black/30 px-1.5 py-1">
      <span className="text-swu-muted">{label} </span>
      <span className={`font-mono ${tone}`}>{value}</span>
    </span>
  );
}

function OrbitSelectorDialog({
  groups,
  selectedId,
  onSelect,
  onClose,
}: {
  groups: Array<[string, OrbitEntry[]]>;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Schiffe im Orbit auswählen')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="max-h-[80vh] w-full max-w-2xl overflow-y-auto border border-swu-border bg-swu-bg text-xs">
        <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">{t('Schiffe im Orbit')}</h3>
          <button type="button" onClick={onClose}>
            {t('Schließen')}
          </button>
        </header>
        {groups.map(([label, ships]) => (
          <div key={label}>
            <h4 className="border-b border-swu-border bg-swu-surface px-3 py-1 font-bold text-swu-muted">
              <ShipName name={label} />
            </h4>
            {ships.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelect(entry.id)}
                aria-pressed={entry.id === selectedId}
                className="block w-full border-b border-swu-border text-left aria-pressed:bg-swu-accent/10"
              >
                <OrbitEntryCard entry={entry} />
              </button>
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}
