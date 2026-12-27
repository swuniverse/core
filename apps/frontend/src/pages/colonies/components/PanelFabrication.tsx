import { useMemo, useState } from 'react';
import { BbCodeText } from '../../../components/BbCodeText';
import { commodityImage } from '../../../lib/assets';
import { getFabricationMenuKind } from '../colony-navigation';
import type { ColonyDetailV2, CommodityDef } from '../types';
import { NumberInput } from '../../../components/NumberInput';
import { useLiveEffect } from '../../../hooks/use-live-effect';
import { t } from '../../../lib/i18n';

// ─── Panel: Fabrikation ──────────────────────────────────────

type FabricationCatalogItem = NonNullable<
  ColonyDetailV2['fabricationCatalog']
>[number];

type ShipyardTypeKey = NonNullable<FabricationCatalogItem['shipyardType']>;
type FabricationTypeKey = ShipyardTypeKey | 'TORPEDO' | 'OTHER';

const TYPE_ORDER: FabricationTypeKey[] = [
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
  'TORPEDO',
  'OTHER',
];

const TYPE_LABELS: Record<FabricationTypeKey, string> = {
  get HULL() { return t('Hülle'); },
  get SHIELDS() { return t('Schilde'); },
  get COMPUTER() { return t('Computer'); },
  get SUBLIGHT_DRIVE() { return t('Antrieb'); },
  get SENSORS() { return t('Sensoren'); },
  get HYPERDRIVE() { return t('Hyperdrive'); },
  get REACTOR() { return t('Reaktor'); },
  get EPS() { return t('Energieleistung'); },
  get ENERGY_WEAPON() { return t('Energiewaffe'); },
  get TORPEDO_BANK() { return t('Torpedorampe'); },
  get SPECIAL() { return t('Spezial'); },
  get TORPEDO() { return t('Torpedos'); },
  get OTHER() { return t('Komponenten'); },
};

const TIER_LABELS: Record<number, string> = {
  get 1() { return t('Stufe I'); },
  get 2() { return t('Stufe II'); },
  get 3() { return t('Stufe III'); },
  get 4() { return t('Stufe IV'); },
};

function getTypeKey(item: FabricationCatalogItem): FabricationTypeKey {
  if (item.queueType === 'TORPEDO') return 'TORPEDO';
  return item.shipyardType ?? 'OTHER';
}

function getTierSort(item: FabricationCatalogItem): number {
  return item.moduleTier ?? item.moduleClass ?? item.moduleLevel ?? 0;
}

function getTierLabel(item: FabricationCatalogItem): string {
  const tier = item.moduleTier;
  const classLabel = item.moduleClass
    ? t('Klasse {{moduleClass}}', { moduleClass: item.moduleClass })
    : item.moduleLevel
      ? t('Klasse {{moduleLevel}}', { moduleLevel: item.moduleLevel })
      : null;
  if (tier && TIER_LABELS[tier]) {
    return classLabel
      ? `${TIER_LABELS[tier]} · ${classLabel}`
      : TIER_LABELS[tier];
  }
  return classLabel ?? t('Ohne Stufe');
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
  functionId = null,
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
  /** Building function of the opened fab; its menu lists only that fab's items. */
  functionId?: number | null;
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
  const menuKind = getFabricationMenuKind(functionId);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const scopedCatalog = useMemo(
    () =>
      functionId == null
        ? catalog
        : catalog.filter((item) =>
            item.buildingFunctionIds.includes(functionId),
          ),
    [catalog, functionId],
  );
  const scopedQueue = useMemo(
    () =>
      functionId == null
        ? queue
        : queue.filter((job) => job.buildingFunctionId === functionId),
    [queue, functionId],
  );

  const outputIdsKey = useMemo(
    () =>
      [
        ...new Set(
          scopedCatalog
            .filter((item) => item.queueType === 'MODULE')
            .map((item) => item.outputCommodityId),
        ),
      ]
        .sort((a, b) => a - b)
        .join(','),
    [scopedCatalog],
  );
  useLiveEffect(() => {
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

  const planCounts = useMemo(() => {
    if (!planId) return null;
    const plan = buildplans.find((p) => String(p.id) === planId);
    const counts = new Map<number, number>();
    for (const sel of plan?.moduleSelections ?? []) {
      counts.set(sel.commodityId, (counts.get(sel.commodityId) ?? 0) + 1);
    }
    return counts;
  }, [planId, buildplans]);

  /** "(Benötigt: n)" per output commodity for the chosen plan, or per module type for a hull. */
  const requirement = useMemo(() => {
    if (planCounts) {
      return (item: FabricationCatalogItem) =>
        planCounts.get(item.outputCommodityId) ?? 0;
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
  }, [planCounts, hullId, shipClassLayouts]);

  // STU: a hull shows only modules that fit it; a plan shows exactly its modules.
  const visibleCatalog = useMemo(
    () =>
      scopedCatalog.filter(
        (item) =>
          (!hullId ||
            (item.compatibleShipClassIds ?? []).includes(Number(hullId))) &&
          (!planCounts || (planCounts.get(item.outputCommodityId) ?? 0) > 0),
      ),
    [scopedCatalog, hullId, planCounts],
  );
  const isFiltering = hullId !== '' || planId !== '';

  const planOptions = useMemo(
    () =>
      hullId
        ? buildplans.filter((plan) => String(plan.shipClassId) === hullId)
        : buildplans,
    [buildplans, hullId],
  );

  const queuedByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const job of scopedQueue) {
      map.set(job.itemKey, (map.get(job.itemKey) ?? 0) + job.amount);
    }
    return map;
  }, [scopedQueue]);
  const activeFunctionSet = useMemo(
    () => new Set(activeFunctionIds),
    [activeFunctionIds],
  );
  const functionFor = (item: FabricationCatalogItem) =>
    functionId != null
      ? activeFunctionSet.has(functionId)
        ? functionId
        : undefined
      : item.buildingFunctionIds.find((id) => activeFunctionSet.has(id));

  const startItem = async (item: FabricationCatalogItem) => {
    const buildingFunctionId = functionFor(item);
    if (!buildingFunctionId) return;
    const amount = Math.floor(Number(amounts[item.itemKey] || 1));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('Bitte eine positive Menge angeben'));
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
      setError(e instanceof Error ? e.message : t('Fabrikation fehlgeschlagen'));
    } finally {
      setBusyKey(null);
    }
  };

  const batchEntries = useMemo(
    () =>
      scopedCatalog
        .filter((item) => item.queueType === 'MODULE')
        .map((item) => ({
          item,
          amount: Math.floor(Number(amounts[item.itemKey] ?? 0)),
          fn:
            functionId != null
              ? activeFunctionSet.has(functionId)
                ? functionId
                : undefined
              : item.buildingFunctionIds.find((id) =>
                  activeFunctionSet.has(id),
                ),
        }))
        .filter(
          (entry): entry is typeof entry & { fn: number } =>
            entry.amount > 0 && entry.fn != null,
        ),
    [scopedCatalog, amounts, activeFunctionSet, functionId],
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
    for (const { item, amount, fn } of batchEntries) {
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
        e instanceof Error ? e.message : t('Modulherstellung fehlgeschlagen'),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const cancelJob = async (queueId: number, jobAmount: number) => {
    const requested = Math.floor(Number(cancelAmounts[queueId] ?? jobAmount));
    if (!Number.isFinite(requested) || requested <= 0) {
      setError(t('Bitte eine positive Menge angeben'));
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
      setError(e instanceof Error ? e.message : t('Abbruch fehlgeschlagen'));
    } finally {
      setBusyKey(null);
    }
  };

  const groupedTypes = useMemo(() => {
    const types = new Map<
      FabricationTypeKey,
      Map<string, FabricationCatalogItem[]>
    >();
    for (const item of visibleCatalog) {
      const typeKey = getTypeKey(item);
      const tierLabel = getTierLabel(item);
      if (!types.has(typeKey)) types.set(typeKey, new Map());
      const tierGroups = types.get(typeKey)!;
      tierGroups.set(tierLabel, [...(tierGroups.get(tierLabel) ?? []), item]);
    }
    return Array.from(types.entries())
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
        (a, b) => TYPE_ORDER.indexOf(a.typeKey) - TYPE_ORDER.indexOf(b.typeKey),
      );
  }, [visibleCatalog]);

  const toggleType = (key: string) => {
    setOpenTypes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const showFilters =
    menuKind === 'module' &&
    (buildplans.length > 0 || shipClassLayouts.length > 0);
  const batchLabel =
    menuKind === 'component' ? t('Komponentenherstellung') : t('Modulherstellung');
  const selectClass =
    'min-w-0 flex-1 bg-swu-bg/60 border border-swu-border/40 rounded px-2 py-1 text-xs text-swu-primary';

  return (
    <div className="space-y-2">
      {error && (
        <div className="bg-red-500/10 border border-red-500/40 rounded px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="bg-swu-surface border border-swu-border rounded overflow-hidden">
        {showFilters && (
          <div className="flex flex-wrap gap-2 px-3 py-2 border-b border-swu-border/30">
            <select
              aria-label={t('Rumpf')}
              value={hullId}
              onChange={(e) => {
                setHullId(e.target.value);
                setPlanId('');
              }}
              className={selectClass}
            >
              <option value="">{t('Alle Rümpfe')}</option>
              {shipClassLayouts
                .filter((layout) => layout.unlocked !== false)
                .map((layout) => (
                  <option key={layout.shipClassId} value={layout.shipClassId}>
                    {shipClasses.find((c) => c.id === layout.shipClassId)
                      ?.name ?? t('Rumpf #{{shipClassId}}', { shipClassId: layout.shipClassId })}
                  </option>
                ))}
            </select>
            <select
              aria-label={t('Bauplan')}
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className={selectClass}
            >
              <option value="">{t('Alle Baupläne')}</option>
              {planOptions.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {groupedTypes.length === 0 ? (
          <div className="px-3 py-4 text-xs text-swu-muted">
            {isFiltering
              ? t('Keine passenden Module.')
              : t('Keine herstellbaren Einträge. Benötigt eine passende Fabrik und Forschung.')}
          </div>
        ) : (
          <div className="space-y-1 p-2">
            {groupedTypes.map(({ typeKey, tiers }) => {
              const typeOpen =
                isFiltering ||
                groupedTypes.length === 1 ||
                openTypes.has(typeKey);
              const iconId = tiers[0]?.items[0]?.outputCommodityId;
              return (
                <div
                  key={typeKey}
                  className="overflow-hidden rounded border border-swu-border/50"
                >
                  <button
                    type="button"
                    onClick={() => toggleType(typeKey)}
                    aria-expanded={typeOpen}
                    className="w-full px-2 py-1 bg-swu-bg/40 text-xs text-swu-primary flex items-center gap-2 hover:bg-swu-bg/70"
                  >
                    {iconId != null && (
                      <img
                        src={commodityImage(iconId)}
                        alt=""
                        className="h-4 w-4 shrink-0 object-contain"
                        loading="lazy"
                      />
                    )}
                    <span>{TYPE_LABELS[typeKey]}</span>
                  </button>
                  {typeOpen &&
                    tiers.map(({ tierLabel, items }) => (
                      <div key={`${typeKey}-${tierLabel}`}>
                        <div className="px-3 py-1 text-[10px] font-bold text-swu-muted uppercase bg-swu-bg/35">
                          {tierLabel}
                        </div>
                        <div className="divide-y divide-swu-border/10">
                          {items.map((item) => (
                            <FabricationRow
                              key={item.itemKey}
                              item={item}
                              amount={amounts[item.itemKey] ?? ''}
                              onAmountChange={(value) =>
                                setAmounts((prev) => ({
                                  ...prev,
                                  [item.itemKey]: value,
                                }))
                              }
                              required={requirement?.(item)}
                              queued={queuedByItem.get(item.itemKey) ?? 0}
                              local={
                                storageAmounts[item.outputCommodityId] ?? 0
                              }
                              total={
                                item.queueType === 'MODULE'
                                  ? totals?.[item.outputCommodityId]
                                  : undefined
                              }
                              commodityMap={commodityMap}
                              onOpenCommodityLocations={
                                onOpenCommodityLocations
                              }
                              onStart={
                                item.queueType === 'TORPEDO'
                                  ? {
                                      run: () => startItem(item),
                                      disabled:
                                        functionFor(item) == null ||
                                        busyKey === item.itemKey,
                                    }
                                  : undefined
                              }
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        )}
        {onStartFabricationBatch && menuKind !== 'torpedo' && (
          <div className="px-2 pb-2 text-xs space-y-1">
            <button
              type="button"
              onClick={startBatch}
              disabled={batchEntries.length === 0 || busyKey === 'batch'}
              className="w-full px-2 py-2 rounded border border-swu-border/60 bg-swu-bg/40 text-swu-muted enabled:text-swu-primary enabled:hover:bg-swu-bg/70 disabled:cursor-not-allowed"
            >
              {batchLabel}
            </button>
            {batchEntries.length > 0 && (
              <div
                data-testid="batch-preview"
                className="space-y-0.5 text-[10px] text-swu-muted"
              >
                <div>
                  {t('Gesamtkosten: Energie {{energyNeed}}', { energyNeed: preview.energyNeed })}
                  {preview.rows.map(
                    (row) =>
                      `, ${row.amount} ${commodityMap[row.commodityId]?.name ?? row.commodityId}`,
                  )}
                </div>
                {preview.energyMissing > 0 && (
                  <div className="text-red-300">
                    {t('Fehlmenge Energie: {{energyMissing}}', { energyMissing: preview.energyMissing })}
                  </div>
                )}
                {preview.rows
                  .filter((row) => row.missing > 0)
                  .map((row) => (
                    <div key={row.commodityId} className="text-red-300">
                      {t('Fehlmenge {{name}}: {{missing}}', { name: commodityMap[row.commodityId]?.name ?? row.commodityId, missing: row.missing })}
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
          </div>
        )}
      </div>

      <div className="bg-swu-surface border border-swu-border rounded px-3 py-2">
        <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
          {t('In Bau')}
        </div>
        {scopedQueue.length === 0 ? (
          <div className="text-xs text-swu-muted">{t('Keine aktiven Jobs.')}</div>
        ) : (
          <div className="space-y-1 text-xs">
            {scopedQueue.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-2 border-b border-swu-border/20 pb-1 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="font-bold text-swu-primary truncate">
                    {job.amount}× {job.displayName}
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {t('{{functionName}} · fertig im nächsten Kolonie-Tick', { functionName: job.functionName })}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <NumberInput
                    min={1}
                    max={job.amount}
                    value={cancelAmounts[job.id] ?? String(job.amount)}
                    onChange={(e) =>
                      setCancelAmounts((prev) => ({
                        ...prev,
                        [job.id]: e.target.value,
                      }))
                    }
                    aria-label={t('Abbruchmenge {{displayName}}', { displayName: job.displayName })}
                    className="w-14 bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-xs text-swu-primary"
                  />
                  <button
                    onClick={() => cancelJob(job.id, job.amount)}
                    disabled={busyKey === `queue-${job.id}`}
                    className="px-2 py-1 rounded bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                  >
                    {t('Abbrechen')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FabricationRow({
  item,
  amount,
  onAmountChange,
  required,
  queued,
  local,
  total,
  commodityMap,
  onOpenCommodityLocations,
  onStart,
}: {
  item: FabricationCatalogItem;
  amount: string;
  onAmountChange: (value: string) => void;
  required?: number;
  queued: number;
  local: number;
  total?: number;
  commodityMap: Record<number, CommodityDef>;
  onOpenCommodityLocations?: (
    commodityId: number,
    trigger: HTMLElement,
  ) => void;
  /** Torpedoes are built per row and instantly; modules go through the batch button. */
  onStart?: { run: () => void; disabled: boolean };
}) {
  return (
    <div className="px-3 py-2 text-xs space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <img
            src={commodityImage(item.outputCommodityId)}
            alt=""
            className="h-5 w-5 shrink-0 object-contain"
            loading="lazy"
          />
          <div className="font-bold text-swu-primary truncate">
            {item.displayName}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <NumberInput
            min={1}
            value={amount || ''}
            placeholder={onStart ? '1' : '0'}
            onChange={(e) => onAmountChange(e.target.value)}
            aria-label={t('Menge {{displayName}}', { displayName: item.displayName })}
            className="w-14 bg-swu-bg/60 border border-swu-border/40 rounded px-1 py-1 text-xs text-swu-primary"
          />
          {onStart && (
            <button
              onClick={onStart.run}
              disabled={onStart.disabled}
              className="px-2 py-1 rounded bg-swu-accent/15 text-swu-accent hover:bg-swu-accent/25 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('Herstellen')}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-[10px] text-swu-muted">
        {required != null && (
          <span
            className={(total ?? local) < required ? 'text-amber-300' : undefined}
          >{t('Benötigt: {{required}}', { required })}</span>
        )}
        {total == null ? (
          <span>{t('Lagernd: {{local}}', { local })}</span>
        ) : (
          <span>
            {onOpenCommodityLocations ? (
              <button
                type="button"
                className="underline"
                aria-label={t('Lagerorte {{displayName}}', { displayName: item.displayName })}
                onClick={(e) =>
                  onOpenCommodityLocations(
                    item.outputCommodityId,
                    e.currentTarget,
                  )
                }
              >
                {t('Lagernd: {{total}}', { total })}
              </button>
            ) : (
              t('Lagernd: {{total}}', { total })
            )}
            {` ${t('(lokal {{local}})', { local })}`}
          </span>
        )}
        {item.queueType === 'MODULE' && <span>{t('In Bau: {{queued}}', { queued })}</span>}
      </div>
      <div className="flex flex-wrap gap-2 text-[10px] text-swu-muted">
        <span>{t('{{energyCost}} Energie', { energyCost: item.energyCost ?? 0 })}</span>
        {(item.populationCost ?? 0) > 0 && <span>{item.populationCost}{' '}{t('Arbeiter')}</span>}
        {item.costs.map((cost) => (
          <span key={cost.commodityId}>
            {cost.amount}{' '}
            {commodityMap[cost.commodityId]?.name ?? cost.commodityId}
          </span>
        ))}
      </div>
    </div>
  );
}
