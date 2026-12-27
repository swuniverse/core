import { useState } from 'react';
import { stripShipNameBbCode } from '@swuniverse/shared';
import { commodityImage, shipImage } from '../../../lib/assets';
import { api } from '../../../services/api';
import { ShipName } from '../../../components/ShipName';
import { NumberInput } from '../../../components/NumberInput';
import { useLiveEffect } from '../../../hooks/use-live-effect';
import { t } from '../../../lib/i18n';

type ManagementSource = {
  energy: number;
  energyMax: number;
  storage: Array<{ commodityId: number; amount: number }>;
};

type ManagementData = {
  colony?: ManagementSource;
  station?: ManagementSource;
  ships: Array<{
    id: number;
    name: string;
    shipClassId: number;
    shipClassKey?: string | null;
    /** Foreign ships take no crew changes and hide their state (STU). */
    foreign?: boolean;
    ownerName?: string | null;
    fleetId?: number | null;
    fleetName?: string | null;
    crew: { current: number; max: number; minimum: number } | null;
    battery: { current: number | null; max: number };
    reactor: {
      fuel: { current: number | null; max: number };
      profile: {
        label: string;
        loadUnits: number;
        costs: Array<{ commodityId: number; amount: number }>;
      };
    };
    torpedoes: { torpedoTypeId: number; amount: number } | null;
    /** Types the ship can fire that the source stocks (or already loaded), with the source reserve. */
    possibleTorpedoTypes?: Array<{
      id: number;
      name: string;
      commodityId: number;
      stock: number;
    }>;
    /** Shuttle ramp of the ship; `colony` holds the managing colony or station stock. Null without ramp. */
    shuttles?: {
      capacity: number;
      blockReason: string | null;
      items: Array<{
        commodityId: number;
        name: string;
        ship: number;
        colony: number;
      }>;
    } | null;
    cargo: { used: number; max: number } | null;
    shieldsActive: boolean;
    hyperdriveActive: boolean;
    orbitAssignment?: 'DEFEND' | 'BLOCKADE' | null;
  }>;
};

type OrbitalManagementPanelProps = {
  /** Colony whose orbit is managed; ignored when `endpoint` is given. */
  colonyId?: number;
  /** Management endpoint of another source, e.g. a station's `/spacecraft/:id/ship-management`. */
  endpoint?: string;
  title?: string;
  sourceLabel?: string;
  /** Name of the managing depot in the shuttle dialog. */
  shuttleDepotLabel?: string;
  /** Enables the STU column "Shuttle-Transfer" (colony orbit and station). */
  onTransferShuttles?: (
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ) => Promise<void> | void;
};

/** Crew, battery, reactor and torpedo supply table for ships in a colony orbit or docked at a station. */
export function OrbitalManagementPanel({
  colonyId,
  endpoint = `/colonies/${colonyId}/orbital-management`,
  title = t('Orbitalmanagement'),
  sourceLabel = t('Kolonie-Energie'),
  shuttleDepotLabel = t('Kolonie'),
  onTransferShuttles,
}: OrbitalManagementPanelProps) {
  const [shuttleShip, setShuttleShip] = useState<ManagedShip | null>(null);
  const [data, setData] = useState<ManagementData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<number, ShipValues>>({});
  const [notices, setNotices] = useState<
    Array<{ text: string; rejected: boolean }>
  >([]);
  const [pending, setPending] = useState(false);

  useLiveEffect((background) => {
    void api
      .get<ManagementData>(endpoint)
      .then((next) => {
        setData(next);
        // Keep entered amounts, add ships that just arrived.
        setValues((current) => ({
          ...initialValues(next.ships),
          ...(background ? current : {}),
        }));
      })
      .catch((err: unknown) =>
        !background && setError(
          err instanceof Error
            ? err.message
            : t('Orbitalmanagement nicht verfügbar'),
        ),
      );
  }, [endpoint]);

  if (error)
    return (
      <p role="alert" className="text-xs text-red-400">
        {error}
      </p>
    );
  if (!data)
    return (
      <p className="text-xs text-swu-muted">{t('Orbitalmanagement wird geladen…')}</p>
    );

  const updateValue = (
    shipId: number,
    key: keyof ShipValues,
    value: number,
  ) =>
    setValues((current) => ({
      ...current,
      [shipId]: {
        ...(current[shipId] ?? {
          targetCrew: 0,
          batteryCharge: 0,
          reactorLoad: 0,
          torpedoLoad: 0,
          torpedoTypeId: 0,
        }),
        [key]: value,
      },
    }));
  // STU: every row with an entered change runs, no ship selection needed.
  const changed = (ship: ManagedShip) => {
    const value = values[ship.id];
    if (!value) return false;
    return (
      value.batteryCharge > 0 ||
      value.reactorLoad > 0 ||
      value.torpedoLoad > 0 ||
      (ownCrew(ship) && value.targetCrew !== ship.crew.current)
    );
  };
  async function execute() {
    const names = new Map(data!.ships.map((ship) => [ship.id, stripShipNameBbCode(ship.name)]));
    const ships = data!.ships
      .filter(changed)
      .map((ship) => ({
        shipId: ship.id,
        targetCrew: ownCrew(ship) ? values[ship.id].targetCrew : undefined,
        batteryCharge: values[ship.id].batteryCharge,
        reactorLoad: values[ship.id].reactorLoad,
        torpedoLoad: values[ship.id].torpedoLoad,
        torpedoTypeId: values[ship.id].torpedoTypeId || undefined,
      }));
    if (!ships.length) return;
    setPending(true);
    setError(null);
    try {
      const result = await api.post<{
        results: Array<{
          shipId: number;
          applied: string[];
          rejected: string[];
        }>;
      }>(endpoint, { ships });
      setNotices(
        result.results.flatMap((entry) => {
          const name = names.get(entry.shipId) ?? `#${entry.shipId}`;
          return [
            ...entry.applied.map((text) => ({ text: `${name}: ${text}`, rejected: false })),
            ...entry.rejected.map((text) => ({ text: `${name}: ${text}`, rejected: true })),
          ];
        }),
      );
      const next = await api.get<ManagementData>(
        endpoint,
      );
      setData(next);
      setValues(initialValues(next.ships));
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : t('Versorgung fehlgeschlagen'),
      );
    } finally {
      setPending(false);
    }
  }

  const columns = onTransferShuttles ? 6 : 5;

  return (
    <section className="border border-swu-border bg-swu-surface text-xs">
      <header className="flex items-center justify-between border-b border-swu-border px-2 py-1">
        <h3 className="font-bold text-swu-primary">{title}</h3>
        <span className="font-mono text-swu-muted">
          {sourceLabel} {(data.colony ?? data.station)?.energy ?? 0}/
          {(data.colony ?? data.station)?.energyMax ?? 0}
        </span>
      </header>
      {notices.length > 0 && (
        <div
          role="status"
          className="m-2 border border-swu-border bg-black/30"
        >
          <div className="border-b border-swu-border px-2 py-1 text-center font-bold text-swu-primary">
            {t('Meldung')}
          </div>
          {notices.map((notice, index) => (
            <p
              key={index}
              className={`px-2 py-0.5 ${notice.rejected ? 'text-red-300' : ''}`}
            >
              {notice.text}
            </p>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] table-fixed border-collapse">
          <thead className="text-left text-swu-muted">
            <tr>
              <th className="w-[18%] border border-swu-border p-1">{t('Schiff')}</th>
              <th className="w-[22%] border border-swu-border p-1">{t('Crew')}</th>
              <th className="w-[14%] border border-swu-border p-1">{t('Batterie')}</th>
              <th className="w-[19%] border border-swu-border p-1">{t('Reaktor')}</th>
              <th className="w-[16%] border border-swu-border p-1">{t('Torpedos')}</th>
              {onTransferShuttles && (
                <th className="w-[11%] border border-swu-border p-1">
                  {t('Shuttle-Transfer')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {groupShips(data.ships).flatMap(([label, ships]) => [
              ...(label
                ? [
                    <tr key={`group-${label}`}>
                      <td
                        colSpan={columns}
                        className="border border-swu-border bg-black/30 p-1 font-bold text-swu-muted"
                      >
                        <ShipName name={label} />
                      </td>
                    </tr>,
                  ]
                : []),
              ...ships.map((ship) => (
              <tr key={ship.id}>
                <td className="border border-swu-border p-1 font-bold text-swu-primary">
                  <img
                    src={shipImage(ship.shipClassId, ship.shipClassKey)}
                    alt={t('Rumpf {{name}}', { name: stripShipNameBbCode(ship.name) })}
                    className="mb-1 h-8 w-14 object-contain"
                  />
                  <a
                    href={`/spacecraft/${ship.id}`}
                    className="hover:text-swu-accent"
                  >
                    <ShipName name={ship.name} />
                  </a>
                  {ship.cargo && (
                    <div className="text-[10px] font-normal text-swu-muted">
                      {t('Fracht {{used}}/{{max}}', { used: ship.cargo.used, max: ship.cargo.max })}
                    </div>
                  )}
                </td>
                <td className="border border-swu-border p-1">
                  {!ownCrew(ship) ? (
                    <span className="text-[10px] text-swu-muted">
                      {t('Nur bei eigenen Schiffen')}
                    </span>
                  ) : (
                  <>
                  <div className="mb-1 flex justify-between text-[10px] text-swu-muted">
                    <span>{t('Crew')}</span>
                    <span className="font-mono">
                      {t('{{targetCrew}} von {{max}} (Min. {{minimum}})', { targetCrew: values[ship.id]?.targetCrew ?? ship.crew.current, max: ship.crew.max, minimum: ship.crew.minimum })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      aria-label={t('{{name}} Crew', { name: stripShipNameBbCode(ship.name) })}
                      type="range"
                      min={0}
                      max={ship.crew.max}
                      value={values[ship.id]?.targetCrew ?? ship.crew.current}
                      onChange={(event) =>
                        updateValue(
                          ship.id,
                          'targetCrew',
                          Number(event.target.value),
                        )
                      }
                      className="h-1.5 flex-1 accent-swu-accent"
                    />
                    <span className="w-7 text-right font-mono text-swu-primary">
                      {values[ship.id]?.targetCrew ?? ship.crew.current}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateValue(ship.id, 'targetCrew', ship.crew.max)
                      }
                      className="border border-swu-border px-1 text-[10px]"
                    >
                      {t('max')}
                    </button>
                  </div>
                  </>
                  )}
                </td>
                <td className="border border-swu-border p-1">
                  <div className="mb-2 flex justify-between text-[10px] text-swu-muted">
                    <span>{t('Batterie')}</span>
                    <span className="font-mono text-swu-primary">
                      {ship.battery.current ?? '?'}/{ship.battery.max}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <NumberInput
                      aria-label={t('{{name}} Batterie', { name: stripShipNameBbCode(ship.name) })}
                      min={0}
                      value={values[ship.id]?.batteryCharge || ''}
                      onChange={(event) =>
                        updateValue(
                          ship.id,
                          'batteryCharge',
                          Math.max(0, Number(event.target.value) || 0),
                        )
                      }
                      className="w-14 border border-swu-border bg-black px-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateValue(
                          ship.id,
                          'batteryCharge',
                          ship.battery.max - (ship.battery.current ?? 0),
                        )
                      }
                      className="border border-swu-border px-1 text-[10px]"
                    >
                      {t('max')}
                    </button>
                  </div>
                </td>
                <td className="border border-swu-border p-1">
                  <div className="font-mono">
                    {ship.reactor.fuel.current ?? '?'}/{ship.reactor.fuel.max}
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {ship.reactor.profile.label} · +
                    {ship.reactor.profile.loadUnits}
                    <NumberInput
                      aria-label={t('{{name}} Reaktor', { name: stripShipNameBbCode(ship.name) })}
                      min={0}
                      value={values[ship.id]?.reactorLoad || ''}
                      onChange={(event) =>
                        updateValue(
                          ship.id,
                          'reactorLoad',
                          Math.max(0, Number(event.target.value) || 0),
                        )
                      }
                      className="ml-1 w-12 border border-swu-border bg-black px-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateValue(
                          ship.id,
                          'reactorLoad',
                          ship.reactor.fuel.max - (ship.reactor.fuel.current ?? 0),
                        )
                      }
                      className="ml-1 border border-swu-border px-1 text-[10px]"
                    >
                      {t('max')}
                    </button>
                  </div>
                  <div className="flex gap-1">
                    {ship.reactor.profile.costs.map((cost) => (
                      <span
                        key={cost.commodityId}
                        title={t('{{amount}} pro Ladepaket', { amount: cost.amount })}
                      >
                        <img
                          src={commodityImage(cost.commodityId)}
                          alt=""
                          className="inline size-4"
                        />
                        {cost.amount}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="border border-swu-border p-1 font-mono">
                  <div>
                    {t('Geladen: {{value}}', { value: ship.torpedoes
                      ? `${torpedoName(ship, ship.torpedoes.torpedoTypeId)} ${ship.torpedoes.amount}`
                      : '0' })}
                  </div>
                  {(ship.possibleTorpedoTypes ?? []).length === 0 ? (
                    <div className="text-[10px] text-swu-muted">
                      {t('Keine passenden Torpedos im Lager')}
                    </div>
                  ) : (
                    <>
                      {(ship.possibleTorpedoTypes ?? []).map((type) => (
                        <div
                          key={type.id}
                          className="flex items-center gap-1 text-[10px] text-swu-muted"
                        >
                          <img
                            src={commodityImage(type.commodityId)}
                            alt=""
                            className="inline size-4"
                          />
                          {t('{{name}} ({{stock}} im Lager)', { name: type.name, stock: type.stock })}
                        </div>
                      ))}
                      <select
                        aria-label={t('{{name}} Torpedotyp', { name: stripShipNameBbCode(ship.name) })}
                        value={values[ship.id]?.torpedoTypeId ?? 0}
                        // A loaded type must be unloaded before switching (backend rule).
                        disabled={(ship.torpedoes?.amount ?? 0) > 0}
                        onChange={(event) =>
                          updateValue(
                            ship.id,
                            'torpedoTypeId',
                            Number(event.target.value),
                          )
                        }
                        className="mt-1 w-full border border-swu-border bg-black px-1"
                      >
                        {(ship.possibleTorpedoTypes ?? []).map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.name}
                          </option>
                        ))}
                      </select>
                      <div className="mt-1 flex items-center">
                        <NumberInput
                          aria-label={t('{{name}} Torpedomenge', { name: stripShipNameBbCode(ship.name) })}
                          min={0}
                          value={values[ship.id]?.torpedoLoad || ''}
                          onChange={(event) =>
                            updateValue(
                              ship.id,
                              'torpedoLoad',
                              Math.max(0, Number(event.target.value) || 0),
                            )
                          }
                          className="w-12 border border-swu-border bg-black px-1"
                        />
                        <button
                          type="button"
                          onClick={() => updateValue(ship.id, 'torpedoLoad', 99)}
                          className="ml-1 border border-swu-border px-1 text-[10px]"
                        >
                          {t('max')}
                        </button>
                      </div>
                    </>
                  )}
                </td>
                {onTransferShuttles && (
                  <td className="border border-swu-border p-1">
                    {ship.shuttles &&
                      (ship.shuttles.blockReason ? (
                        <span className="text-[10px] text-swu-muted">
                          {ship.shuttles.blockReason}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShuttleShip(ship)}
                          className="border border-swu-border px-1 text-[10px] hover:border-swu-accent"
                        >
                          {t('Shuttle-Management öffnen')}
                        </button>
                      ))}
                  </td>
                )}
              </tr>
              )),
            ])}
            {data.ships.length === 0 && (
              <tr>
                <td
                  colSpan={columns}
                  className="border border-swu-border p-2 text-swu-muted"
                >
                  {t('Keine Schiffe verfügbar.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 border-t border-swu-border p-2">
        <button
          type="button"
          disabled={pending || !data.ships.some(changed)}
          onClick={() => void execute()}
          className="border border-swu-accent px-3 py-1 text-swu-accent disabled:opacity-40"
        >
          {pending ? t('Versorge…') : t('Ausführen')}
        </button>
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
      </div>
      {shuttleShip?.shuttles && onTransferShuttles && (
        <ShuttleTransferDialog
          ship={shuttleShip}
          shuttles={shuttleShip.shuttles}
          depotLabel={shuttleDepotLabel}
          onClose={() => setShuttleShip(null)}
          onSubmit={async (items) => {
            await onTransferShuttles(shuttleShip.id, items);
            setShuttleShip(null);
            setData(await api.get<ManagementData>(endpoint));
          }}
        />
      )}
    </section>
  );
}

/** STU `shuttleManagement.twig`: set the target count per shuttle type on the ship. */
function ShuttleTransferDialog({
  ship,
  shuttles,
  depotLabel,
  onClose,
  onSubmit,
}: {
  ship: ManagedShip;
  shuttles: NonNullable<ManagedShip['shuttles']>;
  depotLabel: string;
  onClose: () => void;
  onSubmit: (items: Array<{ commodityId: number; amount: number }>) => Promise<void>;
}) {
  const [targets, setTargets] = useState<Record<number, number>>(() =>
    Object.fromEntries(shuttles.items.map((item) => [item.commodityId, item.ship])),
  );
  const [pending, setPending] = useState(false);
  const total = shuttles.items.reduce(
    (sum, item) => sum + (targets[item.commodityId] ?? item.ship),
    0,
  );
  const items = shuttles.items
    .map((item) => ({
      commodityId: item.commodityId,
      amount: (targets[item.commodityId] ?? item.ship) - item.ship,
    }))
    .filter((item) => item.amount !== 0);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Shuttle-Transfer {{name}}', { name: stripShipNameBbCode(ship.name) })}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="w-full max-w-md border border-swu-border bg-swu-bg text-xs">
        <header className="flex items-center justify-between border-b border-swu-border px-3 py-2">
          <h3 className="font-bold text-swu-primary">
            {t('Shuttle-Transfer:')}{' '}<ShipName name={ship.name} />
          </h3>
          <button type="button" onClick={onClose}>
            {t('Schließen')}
          </button>
        </header>
        {shuttles.items.length === 0 ? (
          <p className="p-3 text-swu-muted">
            {t('Keine Shuttles auf Schiff oder {{depotLabel}}.', { depotLabel })}
          </p>
        ) : (
          <table className="w-full border-collapse">
            <thead className="text-left text-swu-muted">
              <tr>
                <th className="border border-swu-border p-1">{t('Shuttle-Typ')}</th>
                <th className="border border-swu-border p-1">{depotLabel}</th>
                <th className="border border-swu-border p-1">{t('Auf dem Schiff')}</th>
              </tr>
            </thead>
            <tbody>
              {shuttles.items.map((item) => {
                const target = targets[item.commodityId] ?? item.ship;
                // STU: shuttles are never taken from foreign ships.
                const min = ship.foreign ? item.ship : 0;
                return (
                  <tr key={item.commodityId}>
                    <td className="border border-swu-border p-1">
                      <img
                        src={commodityImage(item.commodityId)}
                        alt=""
                        className="mr-1 inline size-4"
                      />
                      {item.name}
                    </td>
                    <td className="border border-swu-border p-1 font-mono">
                      {item.colony + item.ship - target}
                    </td>
                    <td className="border border-swu-border p-1">
                      <NumberInput
                        aria-label={t('{{name}} auf dem Schiff', { name: item.name })}
                        min={min}
                        max={item.ship + item.colony}
                        value={target}
                        onChange={(event) =>
                          setTargets((current) => ({
                            ...current,
                            [item.commodityId]: Math.min(
                              item.ship + item.colony,
                              Math.max(min, Number(event.target.value) || 0),
                            ),
                          }))
                        }
                        className="w-14 border border-swu-border bg-black px-1"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <footer className="flex items-center gap-2 border-t border-swu-border p-2">
          <span className={total > shuttles.capacity ? 'text-red-300' : 'text-swu-muted'}>
            {t('Summe: {{total}}/{{capacity}}', { total, capacity: shuttles.capacity })}
          </span>
          <button
            type="button"
            disabled={pending || items.length === 0 || total > shuttles.capacity}
            onClick={() => {
              setPending(true);
              void onSubmit(items).finally(() => setPending(false));
            }}
            className="ml-auto border border-swu-accent px-3 py-1 text-swu-accent disabled:opacity-40"
          >
            {t('Transfer starten')}
          </button>
        </footer>
      </section>
    </div>
  );
}

type ManagedShip = ManagementData['ships'][number];

type ShipValues = {
  targetCrew: number;
  batteryCharge: number;
  reactorLoad: number;
  torpedoLoad: number;
  torpedoTypeId: number;
};

function initialValues(ships: ManagedShip[]): Record<number, ShipValues> {
  return Object.fromEntries(
    ships.map((ship) => [
      ship.id,
      {
        targetCrew: ship.crew?.current ?? 0,
        batteryCharge: 0,
        reactorLoad: 0,
        torpedoLoad: 0,
        torpedoTypeId:
          ship.torpedoes?.torpedoTypeId ?? ship.possibleTorpedoTypes?.[0]?.id ?? 0,
      },
    ]),
  );
}

function torpedoName(ship: ManagedShip, typeId: number): string {
  return ship.possibleTorpedoTypes?.find((type) => type.id === typeId)?.name ?? t('Typ {{typeId}}', { typeId });
}

function ownCrew(ship: ManagedShip): ship is ManagedShip & { crew: NonNullable<ManagedShip['crew']> } {
  return !ship.foreign && ship.crew != null;
}

/** STU management groups: fleet (or single ships) and owner; no headings without that data. */
function groupShips(ships: ManagedShip[]): Array<[string, ManagedShip[]]> {
  const groups = new Map<string, ManagedShip[]>();
  for (const ship of ships) {
    const fleet =
      ship.fleetName ?? (ship.fleetId != null ? t('Flotte #{{fleetId}}', { fleetId: ship.fleetId }) : t('Einzelschiffe'));
    const label =
      ship.ownerName === undefined && ship.fleetName === undefined
        ? ''
        : ship.ownerName
          ? t('{{fleet}} von {{owner}}', { fleet, owner: ship.ownerName })
          : fleet;
    groups.set(label, [...(groups.get(label) ?? []), ship]);
  }
  return [...groups.entries()];
}

