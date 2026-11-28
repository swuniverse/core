import { useEffect, useMemo, useState } from 'react';
import { BbCodeText } from '../../../components/BbCodeText';
import type {
  ColonyDetailV2,
  ColonyEffectiveFunction,
  CommodityDef,
} from '../types';

// ─── Panel: Fabrikation ──────────────────────────────────────

type FabricationCatalogItem = NonNullable<
  ColonyDetailV2['fabricationCatalog']
>[number];

type ShipyardGroupKey = NonNullable<FabricationCatalogItem['shipyardGroup']>;
type ShipyardTypeKey = NonNullable<FabricationCatalogItem['shipyardType']>;
type FabricationGroupKey = ShipyardGroupKey | 'TORPEDO' | 'OTHER';
type FabricationTypeKey = ShipyardTypeKey | FabricationGroupKey;

const GROUP_ORDER: FabricationGroupKey[] = [
  'CORE_SYSTEMS',
  'DEFENSE_SYSTEMS',
  'OFFENSE_SYSTEMS',
  'TORPEDO',
  'OTHER',
];

const GROUP_LABELS: Record<FabricationGroupKey, string> = {
  CORE_SYSTEMS: 'Hauptsysteme',
  DEFENSE_SYSTEMS: 'Defensivsysteme',
  OFFENSE_SYSTEMS: 'Offensivsysteme',
  TORPEDO: 'Torpedos',
  OTHER: 'Komponenten',
};

const TYPE_ORDER: ShipyardTypeKey[] = [
  'HULL',
  'SHIELDS',
  'COMPUTER',
  'SUBLIGHT_DRIVE',
  'SENSORS',
  'HYPERDRIVE',
  'REACTOR',
  'EPS',
  'ENERGY_WEAPON',
  'TORPEDO_BANK',
  'SPECIAL',
];

const TYPE_LABELS: Record<ShipyardTypeKey, string> = {
  HULL: 'Hülle',
  SHIELDS: 'Schilde',
  COMPUTER: 'Computer',
  SUBLIGHT_DRIVE: 'Antrieb',
  SENSORS: 'Sensoren',
  HYPERDRIVE: 'Hyperdrive',
  REACTOR: 'Reaktor',
  EPS: 'EPS-Leistung',
  ENERGY_WEAPON: 'Energiewaffe',
  TORPEDO_BANK: 'Torpedobank',
  SPECIAL: 'Spezial',
};

const TIER_LABELS: Record<number, string> = {
  1: 'Stufe I',
  2: 'Stufe II',
  3: 'Stufe III',
  4: 'Stufe IV',
};

function getGroupKey(item: FabricationCatalogItem): FabricationGroupKey {
  if (item.queueType === 'TORPEDO') return 'TORPEDO';
  return item.shipyardGroup ?? 'OTHER';
}

function getTierSort(item: FabricationCatalogItem): number {
  return item.moduleTier ?? item.moduleClass ?? item.moduleLevel ?? 0;
}

function getTierLabel(item: FabricationCatalogItem): string {
  const tier = item.moduleTier;
  const classLabel = item.moduleClass
    ? `Klasse ${item.moduleClass}`
    : item.moduleLevel
      ? `Klasse ${item.moduleLevel}`
      : null;
  if (tier && TIER_LABELS[tier]) {
    return classLabel
      ? `${TIER_LABELS[tier]} · ${classLabel}`
      : TIER_LABELS[tier];
  }
  return classLabel ?? 'Ohne Stufe';
}

export interface FabricationBatchItemResult {
  itemKey: string;
  requested: number;
  accepted: number;
  message: string;
}

export interface FabricationBatchResult {
  items: FabricationBatchItemResult[];
  message: string;
}

export function PanelFabrication({
  catalog,
  queue,
  activeFunctionIds,
  presentFunctions = [],
  commodityMap,
  storageAmounts = {},
  energy,
  buildplans = [],
  shipClasses = [],
  shipClassLayouts = [],
  loadTotals,
  onOpenCommodityLocations,
  onStartFabrication,
  onStartFabricationBatch,
  onCancelFabrication,
}: {
  catalog: NonNullable<ColonyDetailV2['fabricationCatalog']>;
  queue: NonNullable<ColonyDetailV2['fabricationQueue']>;
  activeFunctionIds: number[];
  presentFunctions?: ColonyEffectiveFunction[];
  commodityMap: Record<number, CommodityDef>;
  storageAmounts?: Record<number, number>;
  /** Current colony energy, for the batch preview. */
  energy?: number;
  buildplans?: NonNullable<ColonyDetailV2['buildplans']>;
  shipClasses?: Array<{ id: number; name: string }>;
  shipClassLayouts?: NonNullable<
    ColonyDetailV2['shipyard']['shipClassLayouts']
  >;
  /** Account-wide stock (storage + cargo) per commodity, loaded once. */
  loadTotals?: (commodityIds: number[]) => Promise<Record<number, number>>;
  onOpenCommodityLocations?: (
    commodityId: number,
    trigger: HTMLElement,
  ) => void;
  onStartFabrication: (
    itemKey: string,
    queueType: 'MODULE' | 'TORPEDO',
    buildingFunctionId: number,
    amount: number,
  ) => Promise<void> | void;
  onStartFabricationBatch?: (
    buildingFunctionId: number,
    items: Array<{ itemKey: string; amount: number }>,
  ) => Promise<FabricationBatchResult>;
  onCancelFabrication: (
    queueId: number,
    amount?: number,
  ) => Promise<void> | void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<Set<FabricationGroupKey>>(
    new Set(),
  );
  const [openTypes, setOpenTypes] = useState<Set<string>>(new Set());
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [cancelAmounts, setCancelAmounts] = useState<Record<number, string>>(
    {},
  );
  const [hullId, setHullId] = useState('');
  const [planId, setPlanId] = useState('');
  const [totals, setTotals] = useState<Record<number, number> | null>(null);
  const [batchResult, setBatchResult] = useState<FabricationBatchResult | null>(
    null,
  );
  const outputIdsKey = useMemo(
    () =>
      [
        ...new Set(
          catalog
            .filter((item) => item.queueType === 'MODULE')
            .map((item) => item.outputCommodityId),
        ),
      ]
        .sort((a, b) => a - b)
        .join(','),
    [catalog],
  );
  useEffect(() => {
    if (!loadTotals || !outputIdsKey) return;
    let cancelled = false;
    loadTotals(outputIdsKey.split(',').map(Number))
      .then((result) => {
        if (!cancelled) setTotals(result);
      })
      .catch(() => {
        if (!cancelled) setTotals(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loadTotals, outputIdsKey]);

  /** "(Benötigt: n)" per output commodity for the chosen plan, or per module type for a hull. */
  const requirement = useMemo(() => {
    if (planId) {
      const plan = buildplans.find((p) => String(p.id) === planId);
      const counts = new Map<number, number>();
      for (const sel of plan?.moduleSelections ?? []) {
        counts.set(sel.commodityId, (counts.get(sel.commodityId) ?? 0) + 1);
      }
      return (item: FabricationCatalogItem) =>
        counts.get(item.outputCommodityId) ?? 0;
    }
    if (hullId) {
      const layout = shipClassLayouts.find(
        (l) => String(l.shipClassId) === hullId,
      );
      const counts = new Map<string, number>();
      for (const slot of layout?.slots ?? []) {
        counts.set(
          slot.moduleCategory,
          (counts.get(slot.moduleCategory) ?? 0) + 1,
        );
      }
      return (item: FabricationCatalogItem) =>
        item.shipyardType ? (counts.get(item.shipyardType) ?? 0) : 0;
    }
    return null;
  }, [planId, hullId, buildplans, shipClassLayouts]);

  const visibleCatalog = useMemo(
    () =>
      requirement
        ? catalog.filter(
            (item) => item.queueType === 'MODULE' && requirement(item) > 0,
          )
        : catalog,
    [catalog, requirement],
  );

  const queuedByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const job of queue) {
      map.set(job.itemKey, (map.get(job.itemKey) ?? 0) + job.amount);
    }
    return map;
  }, [queue]);
  const activeFunctionSet = useMemo(
    () => new Set(activeFunctionIds),
    [activeFunctionIds],
  );

  const startItem = async (item: FabricationCatalogItem) => {
    const buildingFunctionId = item.buildingFunctionIds.find((functionId) =>
      activeFunctionSet.has(functionId),
    );
    if (!buildingFunctionId) return;
    const amount = Math.floor(Number(amounts[item.itemKey] || 1));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Bitte eine positive Menge angeben');
      return;
    }
    setBusyKey(item.itemKey);
    setError(null);
    try {
      await onStartFabrication(
        item.itemKey,
        item.queueType,
        buildingFunctionId,
        amount,
      );
      setAmounts((prev) => {
        const next = { ...prev };
        delete next[item.itemKey];
        return next;
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Fabrikation fehlgeschlagen');
    } finally {
      setBusyKey(null);
    }
  };

  const batchEntries = useMemo(
    () =>
      catalog
        .filter((item) => item.queueType === 'MODULE')
        .map((item) => ({
          item,
          amount: Math.floor(Number(amounts[item.itemKey] ?? 0)),
        }))
        .filter(
          ({ item, amount }) =>
            amount > 0 &&
            item.buildingFunctionIds.some((id) => activeFunctionSet.has(id)),
        ),
    [catalog, amounts, activeFunctionSet],
  );
  const preview = useMemo(() => {
    const need = new Map<number, number>();
    let energyNeed = 0;
    for (const { item, amount } of batchEntries) {
      energyNeed += (item.energyCost ?? 0) * amount;
      for (const cost of item.costs) {
        need.set(
          cost.commodityId,
          (need.get(cost.commodityId) ?? 0) + cost.amount * amount,
        );
      }
    }
    const rows = [...need.entries()].map(([commodityId, amount]) => ({
      commodityId,
      amount,
      missing: Math.max(0, amount - (storageAmounts[commodityId] ?? 0)),
    }));
    return {
      rows,
      energyNeed,
      energyMissing:
        energy == null ? 0 : Math.max(0, energyNeed - Math.floor(energy)),
    };
  }, [batchEntries, storageAmounts, energy]);

  const startBatch = async () => {
    if (!onStartFabricationBatch || batchEntries.length === 0) return;
    const byFunction = new Map<
      number,
      Array<{ itemKey: string; amount: number }>
    >();
    for (const { item, amount } of batchEntries) {
      const fn = item.buildingFunctionIds.find((id) =>
        activeFunctionSet.has(id),
      )!;
      byFunction.set(fn, [
        ...(byFunction.get(fn) ?? []),
        { itemKey: item.itemKey, amount },
      ]);
    }
    setBusyKey('batch');
    setError(null);
    setBatchResult(null);
    const results: FabricationBatchResult[] = [];
    const showResults = () =>
      results.length > 0 &&
      setBatchResult({
        items: results.flatMap((r) => r.items),
        message: results.map((r) => r.message).join(' · '),
      });
    try {
      for (const [fn, items] of byFunction) {
        results.push(await onStartFabricationBatch(fn, items));
      }
      showResults();
      setAmounts({});
    } catch (e: unknown) {
      // Earlier groups are already ordered and paid: show them and clear their
      // amounts so a retry does not order them twice.
      showResults();
      const ordered = new Set(
        results.flatMap((r) => r.items.map((i) => i.itemKey)),
      );
      setAmounts((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([key]) => !ordered.has(key)),
        ),
      );
      setError(
        e instanceof Error ? e.message : 'Modulherstellung fehlgeschlagen',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const cancelJob = async (queueId: number, jobAmount: number) => {
    const requested = Math.floor(Number(cancelAmounts[queueId] ?? jobAmount));
    if (!Number.isFinite(requested) || requested <= 0) {
      setError('Bitte eine positive Menge angeben');
      return;
    }
    setBusyKey(`queue-${queueId}`);
    setError(null);
    try {
      await onCancelFabrication(queueId, Math.min(requested, jobAmount));
      setCancelAmounts((prev) => {
        const next = { ...prev };
        delete next[queueId];
        return next;
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Abbruch fehlgeschlagen');
    } finally {
      setBusyKey(null);
    }
  };

  const presentFunctionMap = useMemo(
    () => new Map(presentFunctions.map((fn) => [fn.id, fn])),
    [presentFunctions],
  );

  const groupedCatalog = useMemo(() => {
    const groups = new Map<
      FabricationGroupKey,
      Map<FabricationTypeKey, Map<string, FabricationCatalogItem[]>>
    >();

    for (const item of visibleCatalog) {
      const groupKey = getGroupKey(item);
      const typeKey = item.shipyardType ?? groupKey;
      const tierLabel = getTierLabel(item);
      if (!groups.has(groupKey)) {
        groups.set(groupKey, new Map());
      }
      const typeGroups = groups.get(groupKey)!;
      if (!typeGroups.has(typeKey)) {
        typeGroups.set(typeKey, new Map());
      }
      const tierGroups = typeGroups.get(typeKey)!;
      tierGroups.set(tierLabel, [...(tierGroups.get(tierLabel) ?? []), item]);
    }

    return GROUP_ORDER.map((groupKey) => {
      const typeGroups = groups.get(groupKey);
      if (!typeGroups) return null;
      return {
        groupKey,
        types: Array.from(typeGroups.entries())
          .map(([typeKey, tierGroups]) => ({
            typeKey,
            tiers: Array.from(tierGroups.entries())
              .map(([tierLabel, items]) => ({
                tierLabel,
                tierSort: Math.min(...items.map(getTierSort)),
                items: items.sort(
                  (a, b) =>
                    (a.moduleClass ?? a.moduleLevel ?? 0) -
                      (b.moduleClass ?? b.moduleLevel ?? 0) ||
                    a.displayName.localeCompare(b.displayName, 'de'),
                ),
              }))
              .sort(
                (a, b) =>
                  a.tierSort - b.tierSort ||
                  a.tierLabel.localeCompare(b.tierLabel, 'de'),
              ),
          }))
          .sort(
            (a, b) =>
              TYPE_ORDER.indexOf(a.typeKey as ShipyardTypeKey) -
              TYPE_ORDER.indexOf(b.typeKey as ShipyardTypeKey),
          ),
      };
    }).filter((group): group is NonNullable<typeof group> => group !== null);
  }, [visibleCatalog]);

  const searchLower = search.toLowerCase();
  const isSearching = searchLower.length > 0 || requirement != null;

  const filteredCatalog = useMemo(() => {
    if (searchLower.length === 0) return groupedCatalog;
    return groupedCatalog
      .map((group) => ({
        ...group,
        types: group.types
          .map((type) => ({
            ...type,
            tiers: type.tiers
              .map((tier) => ({
                ...tier,
                items: tier.items.filter((item) =>
                  item.displayName.toLowerCase().includes(searchLower),
                ),
              }))
              .filter((tier) => tier.items.length > 0),
          }))
          .filter((type) => type.tiers.length > 0),
      }))
      .filter((group) => group.types.length > 0);
  }, [groupedCatalog, searchLower]);

  const toggleGroup = (key: FabricationGroupKey) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleType = (key: string) => {
    setOpenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const getFunctionLabel = (item: FabricationCatalogItem) => {
    const presentFunctionId =
      item.buildingFunctionIds.find((id) => presentFunctionMap.has(id)) ??
      item.buildingFunctionIds[0];
    const name =
      presentFunctionMap.get(presentFunctionId)?.name ??
      `Funktion #${presentFunctionId}`;
    const status = item.buildingFunctionIds.some((functionId) =>
      activeFunctionSet.has(functionId),
    )
      ? 'aktiv'
      : 'inaktiv';
    return `${name} · ${status}`;
  };

  return (
    <div className="space-y-2">
      {error && (
        <div className="bg-red-500/10 border border-red-500/40 rounded px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="bg-swu-surface border border-swu-border rounded px-3 py-2">
        <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
          Aktive Fertigung
        </div>
        {queue.length === 0 ? (
          <div className="text-xs text-swu-muted">Keine aktiven Jobs.</div>
        ) : (
          <div className="space-y-1 text-xs">
            {queue.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-2 border-b border-swu-border/20 pb-1 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="font-bold text-swu-primary truncate">
                    {job.amount}× {job.displayName}
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {job.functionName} · fertig im nächsten Kolonie-Tick
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={job.amount}
                    value={cancelAmounts[job.id] ?? String(job.amount)}
                    onChange={(e) =>
                      setCancelAmounts((prev) => ({
                        ...prev,
                        [job.id]: e.target.value,
                      }))
                    }
                    aria-label={`Abbruchmenge ${job.displayName}`}
                    className="w-14 bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-xs text-swu-primary"
                  />
                  <button
                    onClick={() => cancelJob(job.id, job.amount)}
                    disabled={busyKey === `queue-${job.id}`}
                    className="px-2 py-1 rounded bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                  >
                    Abbrechen
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-swu-surface border border-swu-border rounded overflow-hidden">
        <div className="px-3 py-2 border-b border-swu-border/30">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Modul suchen…"
            className="w-full bg-swu-bg/60 border border-swu-border/40 rounded px-2 py-1.5 text-xs text-swu-primary placeholder:text-swu-muted/60 focus:outline-none focus:border-swu-accent/50"
          />
          {(buildplans.length > 0 || shipClassLayouts.length > 0) && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <label className="flex items-center gap-1 text-swu-muted">
                Rumpf
                <select
                  value={hullId}
                  onChange={(e) => {
                    setHullId(e.target.value);
                    setPlanId('');
                  }}
                  className="bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-swu-primary"
                >
                  <option value="">Alle</option>
                  {shipClassLayouts
                    .filter((layout) => layout.unlocked !== false)
                    .map((layout) => (
                      <option
                        key={layout.shipClassId}
                        value={layout.shipClassId}
                      >
                        {shipClasses.find((c) => c.id === layout.shipClassId)
                          ?.name ?? `Rumpf #${layout.shipClassId}`}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-swu-muted">
                Bauplan
                <select
                  value={planId}
                  onChange={(e) => {
                    setPlanId(e.target.value);
                    setHullId('');
                  }}
                  className="bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-swu-primary"
                >
                  <option value="">Alle</option>
                  {buildplans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {filteredCatalog.length === 0 ? (
          <div className="px-3 py-4 text-xs text-swu-muted">
            {isSearching
              ? 'Keine Treffer.'
              : 'Keine herstellbaren Einträge. Benötigt eine passende Fabrik und Forschung.'}
          </div>
        ) : (
          <div className="divide-y divide-swu-border/30">
            {filteredCatalog.map(({ groupKey, types }) => {
              const groupOpen = isSearching || openGroups.has(groupKey);
              return (
                <section key={groupKey}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(groupKey)}
                    className="w-full px-3 py-2 bg-swu-bg/60 text-xs font-bold text-swu-accent uppercase tracking-wide flex items-center justify-between"
                  >
                    <span>{GROUP_LABELS[groupKey]}</span>
                    <span
                      className={`text-swu-muted transition-transform ${groupOpen ? 'rotate-90' : ''}`}
                    >
                      ▸
                    </span>
                  </button>
                  {groupOpen && (
                    <div className="space-y-3 bg-swu-bg/20 p-3">
                      {types.map(({ typeKey, tiers }) => {
                        const typeCompositeKey = `${groupKey}-${typeKey}`;
                        const typeOpen =
                          isSearching || openTypes.has(typeCompositeKey);
                        return (
                          <div
                            key={typeCompositeKey}
                            className="overflow-hidden rounded border border-swu-accent/25 bg-swu-surface shadow-[0_0_0_1px_rgba(113,216,255,0.05)]"
                          >
                            <button
                              type="button"
                              onClick={() => toggleType(typeCompositeKey)}
                              className="w-full border-b border-swu-accent/25 bg-swu-accent/10 px-3 py-2 text-xs font-bold uppercase tracking-wide text-swu-accent flex items-center justify-between"
                            >
                              <span>
                                {TYPE_LABELS[typeKey as ShipyardTypeKey] ??
                                  GROUP_LABELS[typeKey as FabricationGroupKey]}
                              </span>
                              <span
                                className={`text-swu-muted transition-transform ${typeOpen ? 'rotate-90' : ''}`}
                              >
                                ▸
                              </span>
                            </button>
                            {typeOpen &&
                              tiers.map(({ tierLabel, items }) => (
                                <div key={`${typeCompositeKey}-${tierLabel}`}>
                                  <div className="px-3 py-1 text-[10px] font-bold text-swu-muted uppercase bg-swu-bg/35">
                                    {tierLabel}
                                  </div>
                                  <div className="divide-y divide-swu-border/10">
                                    {items.map((item) => {
                                      const output =
                                        commodityMap[item.outputCommodityId];
                                      const canStart =
                                        item.buildingFunctionIds.some(
                                          (functionId) =>
                                            activeFunctionSet.has(functionId),
                                        );
                                      return (
                                        <div
                                          key={item.itemKey}
                                          className="px-3 py-2 text-xs space-y-1.5"
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                              <div className="font-bold text-swu-primary truncate">
                                                {item.displayName}
                                                {requirement && (
                                                  <span className="ml-1 font-normal text-swu-muted">
                                                    {`(Benötigt: ${requirement(item)})`}
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[10px] text-swu-muted">
                                                Output: {item.outputAmount}×{' '}
                                                {output?.name ??
                                                  `Ware #${item.outputCommodityId}`}{' '}
                                                · {getFunctionLabel(item)}
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-1">
                                              <input
                                                type="number"
                                                min={1}
                                                value={
                                                  amounts[item.itemKey] ?? ''
                                                }
                                                placeholder="1"
                                                onChange={(e) =>
                                                  setAmounts((prev) => ({
                                                    ...prev,
                                                    [item.itemKey]:
                                                      e.target.value,
                                                  }))
                                                }
                                                aria-label={`Menge ${item.displayName}`}
                                                className="w-14 bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-xs text-swu-primary"
                                              />
                                              <button
                                                onClick={() => startItem(item)}
                                                disabled={
                                                  !canStart ||
                                                  busyKey === item.itemKey
                                                }
                                                className="px-2 py-1 rounded bg-swu-accent/15 text-swu-accent hover:bg-swu-accent/25 disabled:opacity-40 disabled:cursor-not-allowed"
                                              >
                                                {item.queueType === 'TORPEDO'
                                                  ? 'Herstellen'
                                                  : 'Starten'}
                                              </button>
                                            </div>
                                          </div>
                                          <div className="flex flex-wrap gap-2 text-[10px] text-swu-muted">
                                            {(() => {
                                              const local =
                                                storageAmounts[
                                                  item.outputCommodityId
                                                ] ?? 0;
                                              const total =
                                                item.queueType === 'MODULE'
                                                  ? totals?.[
                                                      item.outputCommodityId
                                                    ]
                                                  : undefined;
                                              if (total == null) {
                                                return (
                                                  <span>{`Lagernd: ${local}`}</span>
                                                );
                                              }
                                              return (
                                                <span>
                                                  {onOpenCommodityLocations ? (
                                                    <button
                                                      type="button"
                                                      className="underline"
                                                      aria-label={`Lagerorte ${item.displayName}`}
                                                      onClick={(e) =>
                                                        onOpenCommodityLocations(
                                                          item.outputCommodityId,
                                                          e.currentTarget,
                                                        )
                                                      }
                                                    >
                                                      {`Lagernd: ${total}`}
                                                    </button>
                                                  ) : (
                                                    `Lagernd: ${total}`
                                                  )}
                                                  {` (lokal ${local})`}
                                                </span>
                                              );
                                            })()}
                                            {item.queueType === 'MODULE' && (
                                              <span>
                                                In Bau:{' '}
                                                {queuedByItem.get(
                                                  item.itemKey,
                                                ) ?? 0}
                                              </span>
                                            )}
                                            <span>
                                              Energie: {item.energyCost ?? 0}
                                            </span>
                                            {item.costs.map((cost) => (
                                              <span key={cost.commodityId}>
                                                {cost.amount}{' '}
                                                {commodityMap[cost.commodityId]
                                                  ?.name ?? cost.commodityId}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {onStartFabricationBatch && (
          <div className="border-t border-swu-border/30 px-3 py-2 text-xs space-y-1">
            {batchEntries.length > 0 && (
              <div
                data-testid="batch-preview"
                className="space-y-0.5 text-[10px] text-swu-muted"
              >
                <div>
                  {`Gesamtkosten: Energie ${preview.energyNeed}`}
                  {preview.rows.map(
                    (row) =>
                      `, ${row.amount} ${commodityMap[row.commodityId]?.name ?? row.commodityId}`,
                  )}
                </div>
                {preview.energyMissing > 0 && (
                  <div className="text-red-300">
                    {`Fehlmenge Energie: ${preview.energyMissing}`}
                  </div>
                )}
                {preview.rows
                  .filter((row) => row.missing > 0)
                  .map((row) => (
                    <div key={row.commodityId} className="text-red-300">
                      {`Fehlmenge ${commodityMap[row.commodityId]?.name ?? row.commodityId}: ${row.missing}`}
                    </div>
                  ))}
              </div>
            )}
            {batchResult && (
              <div
                data-testid="batch-result"
                className="space-y-0.5 text-[10px]"
              >
                <div className="font-bold text-swu-primary">
                  <BbCodeText text={batchResult.message} as="span" inlineOnly />
                </div>
                {batchResult.items.map((r, i) => (
                  <div
                    key={`${r.itemKey}-${i}`}
                    className={
                      r.accepted < r.requested
                        ? 'text-red-300'
                        : 'text-swu-muted'
                    }
                  >
                    {r.message}
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={startBatch}
              disabled={batchEntries.length === 0 || busyKey === 'batch'}
              className="px-2 py-1 rounded bg-swu-accent/15 text-swu-accent hover:bg-swu-accent/25 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Modulherstellung
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
