import { useState } from 'react';
import { shipImage } from '../../../lib/assets';
import type { ColonyDetailV2, CommodityDef, ShipClassDef } from '../types';
import { NumberInput } from '../../../components/NumberInput';
import { t } from '../../../lib/i18n';
import { catalogText } from '../../../lib/server-text';

const HULL_CATEGORY_LABELS: Record<string, string> = {
  get FIGHTER() { return t('Jäger'); },
  get FREIGHTER() { return t('Frachter'); },
};

// ─── Panel: Hangar ───────────────────────────────────────────

export function PanelHangar({
  hangar,
  commodityMap,
  onBuildAirfieldRump,
  onStartHangarShip,
  onBack,
  shipClasses = [],
  initialView = 'actions',
  yard = 'airfield',
}: {
  /** Landefeld: freighters and colony ships. Jägerwerft: those plus fighters and shuttles. */
  yard?: 'airfield' | 'fighterYard';
  shipClasses?: ShipClassDef[];
  initialView?: 'actions' | 'build' | 'start';
  /** Back to the yard overview (Schiffsbau). */
  onBack?: () => void;
  hangar: NonNullable<ColonyDetailV2['hangar']>;
  commodityMap: Record<number, CommodityDef>;
  // A returned string is the server message to show (e.g. partial build).
  onBuildAirfieldRump: (
    shipClassId: number,
    amount: number,
  ) => Promise<string | void> | string | void;
  onStartHangarShip: (
    shipClassId: number,
    name?: string,
    landedKey?: string,
  ) => Promise<void> | void;
}) {
  const isFighterYardHull = (shipClassId: number) => {
    const shipClass = shipClasses.find((entry) => entry.id === shipClassId);
    // Work bees (size 0) are built at the Landefeld, like colony ships and freighters.
    return shipClass?.category === 'FIGHTER' && shipClass.role !== 'COLONIZER' && shipClass.role !== 'WORKBEE';
  };
  // The Jägerwerft builds everything; the Landefeld builds no fighters or shuttles.
  const inYard = (shipClassId: number) =>
    yard === 'fighterYard' || !isFighterYardHull(shipClassId);
  const buildable = hangar.buildable.filter((item) => inYard(item.shipClassId));
  // Starting follows the server: an active Landefeld (also part of a spaceport) starts every hull, a Jägerwerft alone
  // only fighters and shuttles.
  const startable = hangar.startable.filter(
    (item) => yard === 'airfield' || hangar.hasAirfield || isFighterYardHull(item.shipClassId),
  );
  const [view, setView] = useState<'actions' | 'build' | 'start'>(initialView);
  const [amountByClass, setAmountByClass] = useState<Record<number, number>>(
    {},
  );
  const [nameByClass, setNameByClass] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (
    key: string,
    action: () => Promise<string | void> | string | void,
  ) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await action();
      if (typeof result === 'string') setNotice(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('Hangar-Aktion fehlgeschlagen'));
    } finally {
      setBusy(null);
    }
  };

  /** One row per landed ship, then one for the new hulls of its class. */
  const startRows = startable.flatMap((item) => {
    const landed = item.landedShips ?? [];
    const fresh = item.amount - landed.length;
    return [
      ...landed.map((ship) => ({
        item, landed: ship, id: ship.key, title: `${ship.name} (${item.shipClassName})`,
        crewRequired: ship.crewRequired, lockReason: ship.startLockReason,
      })),
      ...(fresh > 0
        ? [{
            item, landed: null, id: String(item.shipClassId), title: `${item.shipClassName} ×${fresh}`,
            crewRequired: item.crewRequired, lockReason: item.startLockReason,
          }]
        : []),
    ];
  });

  const startableCount = startable.reduce(
    (sum, item) => sum + Math.max(0, item.amount),
    0,
  );

  if (view === 'actions') {
    return (
      <div className="space-y-3">
        <div className="rounded border border-swu-border bg-swu-surface px-3 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-lg font-semibold text-swu-primary">
                {t('Jäger-Hangar')}
              </div>
              <div className="text-xs text-swu-muted">
                {t('Wähle eine Hangaraktion. Schiffe werden beim Landen automatisch repariert.')}
              </div>
              {!hangar.hasAirfield && (
                <div className="text-[10px] text-yellow-300">
                  {t('Landeplattform, Raumbahnhof oder Raumhafen nicht aktiv.')}
                </div>
              )}
            </div>
            {onBack && (
              <button
                onClick={onBack}
                className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
              >
                {t('← Werften')}
              </button>
            )}
          </div>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setView('build')}
            className="rounded border border-swu-accent/50 bg-swu-accent/10 px-4 py-3 text-left text-sm font-semibold text-swu-accent hover:bg-swu-accent/20"
          >
            {t('Rumpfbau')}
            <div className="mt-1 text-[10px] font-normal text-swu-muted">
              {t('Rümpfe dieses Hangars bauen ({{total}} Typen verfügbar).', { total: buildable.length })}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setView('start')}
            className="rounded border border-cyan-500/40 bg-cyan-500/5 px-4 py-3 text-left text-sm font-semibold text-cyan-300 hover:bg-cyan-500/10"
          >
            {t('Starten')}
            <div className="mt-1 text-[10px] font-normal text-swu-muted">
              {t('{{startableCount}} startbare Rümpfe im Hangar.', { startableCount })}
            </div>
          </button>
        </div>
      </div>
    );
  }

  const backToActions = (
    <button
      onClick={() =>
        initialView !== 'actions' && onBack ? onBack() : setView('actions')
      }
      className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
    >
      {initialView !== 'actions' && onBack ? t('← Jäger-Hangar') : t('← Hangar')}
    </button>
  );

  return (
    <div className="space-y-2">
      <div>{backToActions}</div>
      <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs">
        <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
          {t('Hangarbestand')}
        </div>
        {hangar.inventory.every((item) => item.amount <= 0) ? (
          <div className="text-swu-muted">{t('Keine Rümpfe im Hangar.')}</div>
        ) : (
          <div className="space-y-1">
            {hangar.inventory
              .filter((item) => item.amount > 0)
              .map((item) => (
                <div
                  key={item.hangarCommodityId}
                  className="flex justify-between"
                >
                  <span className="text-swu-primary">{item.displayName}</span>
                  <span className="font-mono text-swu-muted">
                    ×{item.amount}
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>

      {view === 'build' && (
        <div className="space-y-3">
          <div className="rounded border border-swu-border bg-swu-surface px-3 py-2">
            <div className="text-sm font-semibold text-swu-primary">
              {t('Rumpf auswählen')}
              <span className="ml-2 text-xs font-normal text-swu-muted">
                {t('Jäger-Hangar')}
              </span>
            </div>
            <div className="text-[10px] text-swu-muted">
              {t('Hangarrümpfe werden direkt aus Ressourcen gebaut, ohne Moduldesigner.')}
            </div>
            {!hangar.hasAirfield && (
              <div className="mt-1 text-[10px] text-red-400">
                {t('Aktives Landefeld, aktiver Raumbahnhof oder Raumhafen erforderlich.')}
              </div>
            )}
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {buildable.map((item) => {
              const amount = amountByClass[item.shipClassId] ?? 1;
              const shipClass = shipClasses.find(
                (entry) => entry.id === item.shipClassId,
              );
              return (
                <div
                  key={item.shipClassId}
                  className="flex flex-col rounded border border-swu-border bg-swu-surface px-3 py-3 text-left"
                >
                  <img
                    src={shipImage(item.shipClassId, item.shipClassKey)}
                    alt={item.shipClassName}
                    className="mb-1 h-12 object-contain"
                  />
                  <div className="font-semibold text-swu-primary">
                    {item.shipClassName}
                  </div>
                  {shipClass && (
                    <div className="text-[10px] text-swu-muted">
                      {t('Typ: {{value}} · Hülle {{hullBase}} · Schilde {{shieldBase}}', { value: HULL_CATEGORY_LABELS[shipClass.category] ??
                        shipClass.category, hullBase: item.hull ?? shipClass.hullBase, shieldBase: item.shields ?? shipClass.shieldBase })}
                    </div>
                  )}
                  {item.massProduced && (
                    <div className="text-[10px] text-swu-muted">
                      {t('Serienbau: feste Ausrüstung, bis zu 50 Stück auf einmal.')}
                    </div>
                  )}
                  <div className="mt-2 text-[10px] text-swu-muted">
                    {t('Crew {{crewRequired}}{{value}}', { crewRequired: item.crewRequired, value: shipClass ? ` ${t('· Laderaum {{cargoCapacity}}', { cargoCapacity: shipClass.cargoCapacity })}` : '' })}
                  </div>
                  <div className="mt-1 text-[10px] text-swu-muted">
                    {t('Energie Bau {{buildEnergyCost}} · Start {{startEnergyCost}}', { buildEnergyCost: item.buildEnergyCost, startEnergyCost: item.startEnergyCost })}
                  </div>
                  <div className="mt-1 text-[10px] text-swu-muted">
                    {t('Kosten: {{value}}', { value: item.buildCosts
                      .map(
                        (cost) =>
                          `${cost.amount} ${commodityMap[cost.commodityId]?.name ?? `#${cost.commodityId}`}`,
                      )
                      .join(', ') })}
                  </div>
                  {item.maxBuildable <= 0 && (
                    <div className="mt-1 text-[10px] text-red-400">
                      {t('Nicht baubar: Energie oder benötigte Ressourcen fehlen.')}
                    </div>
                  )}
                  <div className="mt-auto flex items-center gap-1 pt-2">
                    <NumberInput
                      min={1}
                      max={50}
                      value={amount || ''}
                      onChange={(e) =>
                        setAmountByClass((current) => ({
                          ...current,
                          [item.shipClassId]: Math.max(
                            1,
                            Number(e.target.value) || 1,
                          ),
                        }))
                      }
                      className="w-16 px-2 py-1 bg-swu-bg border border-swu-border rounded text-[10px] text-swu-primary"
                    />
                    <div className="flex-1 text-[10px] text-swu-muted font-mono">
                      {t('max. {{maxBuildable}}', { maxBuildable: item.maxBuildable })}
                    </div>
                    <button
                      onClick={() =>
                        run(`build-${item.shipClassId}`, () =>
                          onBuildAirfieldRump(item.shipClassId, amount),
                        )
                      }
                      disabled={
                        (!hangar.hasAirfield && !hangar.hasFighterShipyard) ||
                        amount > item.maxBuildable ||
                        busy === `build-${item.shipClassId}`
                      }
                      className="px-2 py-1 bg-swu-accent/20 border border-swu-accent text-swu-accent text-[10px] rounded disabled:opacity-40"
                    >
                      {t('Bauen')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'start' && (
        <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
          <div className="text-[10px] font-bold text-swu-muted uppercase">
            {t('Startbereit')}
          </div>
          {startRows.length === 0 ? (
            <div className="text-swu-muted">{t('Keine startbaren Rümpfe.')}</div>
          ) : (
            startRows.map(({ item, landed, id, title, crewRequired, lockReason }) => (
              <div
                key={id}
                className="flex items-center gap-2 border-b border-swu-border/20 pb-2 last:border-0 last:pb-0"
              >
                <div className="flex-1">
                  <div className="font-bold text-swu-primary">{title}</div>
                  <div className="text-[10px] text-swu-muted">
                    {landed ? t('Gelandetes Schiff, startet unverändert') : t('Neuer Rumpf mit Standardausrüstung')}
                  </div>
                  {landed && (
                    <div className="text-[10px] text-swu-muted">
                      {t('Module: {{modules}}', { modules: landed.modules.map((module) => `${catalogText(module.name)} ${module.level}`).join(', ') })}
                    </div>
                  )}
                  <div className="text-[10px] text-swu-muted">
                    {t('Startenergie {{startEnergyCost}}{{value}} · Crew {{crewRequired}}', { startEnergyCost: item.startEnergyCost, value: (item.startCosts ?? [])
                      .map(
                        (cost) =>
                          ` + ${cost.amount} ${commodityMap[cost.commodityId]?.name ?? `#${cost.commodityId}`}`,
                      )
                      .join(''), crewRequired })}
                  </div>
                  {lockReason && (
                    <div className="text-[10px] text-red-400">{lockReason}</div>
                  )}
                </div>
                {!landed && (
                  <input
                    type="text"
                    placeholder={t('Name optional')}
                    value={nameByClass[item.shipClassId] ?? ''}
                    onChange={(e) =>
                      setNameByClass((current) => ({
                        ...current,
                        [item.shipClassId]: e.target.value,
                      }))
                    }
                    className="w-36 px-2 py-1 bg-swu-bg border border-swu-border rounded text-[10px] text-swu-primary"
                  />
                )}
                <button
                  onClick={() =>
                    run(`start-${id}`, () =>
                      landed
                        ? onStartHangarShip(item.shipClassId, undefined, landed.key)
                        : onStartHangarShip(item.shipClassId, nameByClass[item.shipClassId]),
                    )
                  }
                  disabled={!!lockReason || busy === `start-${id}`}
                  className="px-2 py-1 bg-swu-accent/20 border border-swu-accent text-swu-accent text-[10px] rounded disabled:opacity-40"
                >
                  {t('Starten')}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {notice && <p className="text-[10px] text-swu-accent">{notice}</p>}
      {error && <p className="text-[10px] text-red-400">{error}</p>}
    </div>
  );
}
