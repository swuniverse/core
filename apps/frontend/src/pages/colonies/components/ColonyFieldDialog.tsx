import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DOME_BUILD_SECONDS,
  DOME_COSTS,
  isDomeTerrainTile,
  type ColonyFieldYieldDto,
} from '@swuniverse/shared';
import {
  buildingImage,
  colonyDomeImage,
  colonyFieldTileImage,
  commodityImage,
} from '../../../lib/assets';
import type {
  BuildingDef,
  BuildingRepairPreview,
  ColonyField,
  ColonyFieldUpgrade,
  CommodityDef,
  TerraformingDef,
  TerrainBaseTypes,
} from '../types';
import { getTerraformingOptionsForField, isBonusTerrainTile } from '../utils';
import { FIELD_TYPE_NAMES } from '../constants';
import { formatBoostFactor, formatSignedAmount, terrainName } from '../utils';
import type { ProductionBoostState } from '@swuniverse/shared';
import {
  BONUS_MARKER_META,
  bonusMarkerDescription,
} from '../../../lib/bonus-markers';
import {
  getBuildingContextActions,
  type ColonyContextView,
} from '../colony-navigation';
import {
  hasRepairCostShortage,
  repairErrorMessage,
  RepairCostList,
} from './RepairCostList';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';
import { localeTag, t } from '../../../lib/i18n';

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}min`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return rh > 0 ? `${d}d ${rh}h` : `${d}d`;
  }
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-swu-border/40 pt-3">
      <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-swu-muted">
        {title}
      </div>
      {children}
    </div>
  );
}

export function ColonyFieldDialog({
  field,
  sandboxMode = false,
  children,
  building: catalogBuilding,
  buildingMap,
  commodityMap,
  terraformingDefs,
  terrainBaseTypes,
  onClose,
  onOpenContext,
  onOpenBuildMenu,
  onFilterBuildMenuByCommodity,
  onOpenAcademy,
  onTerraform,
  onBuildDome,
  onRepairWreck,
  onUpgrade,
  onDemolish,
  onToggle,
  colonyId = 0,
  productionBoost = null,
  energyAvailable = 0,
  storageAmounts = {},
  onFetchRepairPreview,
  onRepairBuilding,
  onSetActivateAfterBuild,
  wasteAvailability,
  timeState,
}: {
  field: ColonyField;
  sandboxMode?: boolean;
  children?: ReactNode;
  building?: BuildingDef;
  buildingMap: Record<number, BuildingDef>;
  commodityMap: Record<number, CommodityDef>;
  terraformingDefs: TerraformingDef[];
  terrainBaseTypes?: TerrainBaseTypes;
  onClose: () => void;
  onOpenContext: (view: ColonyContextView, functionId?: number) => void;
  onOpenBuildMenu: () => void;
  onFilterBuildMenuByCommodity: (commodityId: number) => void;
  onOpenAcademy: () => void;
  onTerraform: (
    fieldIndex: number,
    terraformingId: string,
  ) => Promise<void> | void;
  onBuildDome: (fieldIndex: number) => Promise<void> | void;
  onRepairWreck: (fieldIndex: number) => Promise<void> | void;
  onUpgrade: (fieldIndex: number, upgradeId: number) => Promise<void> | void;
  onDemolish: (fieldIndex: number) => Promise<void> | void;
  onToggle: (fieldIndex: number) => Promise<void> | void;
  colonyId?: number;
  /** Start-Produktionsboost; zeigt den Zusatz als Klammerwert. */
  productionBoost?: ProductionBoostState | null;
  energyAvailable?: number;
  storageAmounts?: Record<number, number>;
  onFetchRepairPreview?: (fieldIndex: number) => Promise<BuildingRepairPreview>;
  onRepairBuilding?: (fieldIndex: number) => Promise<void> | void;
  onSetActivateAfterBuild?: (
    fieldIndex: number,
    activateAfterBuild: boolean,
  ) => Promise<void> | void;
  wasteAvailability?: { enabled: boolean; reason?: string };
  timeState?: 'day' | 'night';
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const pendingActionsRef = useRef(new Set<string>());
  const [pendingActions, setPendingActions] = useState<Set<string>>(
    () => new Set(),
  );
  const [repairPreview, setRepairPreview] = useState<
    | { key: string; status: 'loading' }
    | { key: string; status: 'loaded'; preview: BuildingRepairPreview }
    | { key: string; status: 'failed'; message: string }
    | null
  >(null);
  const [repairPending, setRepairPending] = useState(false);
  const [repairError, setRepairError] = useState<string | null>(null);
  const repairPreviewSequenceRef = useRef(0);
  const repairPendingRef = useRef(false);
  const onFetchRepairPreviewRef = useRef(onFetchRepairPreview);
  onFetchRepairPreviewRef.current = onFetchRepairPreview;
  onCloseRef.current = onClose;

  const runAction = (key: string, action: () => Promise<void> | void) => {
    if (pendingActionsRef.current.has(key)) return;
    pendingActionsRef.current.add(key);
    setPendingActions(new Set(pendingActionsRef.current));
    let result: Promise<void> | void;
    try {
      result = action();
    } catch {
      pendingActionsRef.current.delete(key);
      setPendingActions(new Set(pendingActionsRef.current));
      return;
    }
    void Promise.resolve(result)
      .catch(() => undefined)
      .finally(() => {
        pendingActionsRef.current.delete(key);
        setPendingActions(new Set(pendingActionsRef.current));
      });
  };

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  const terrain = terrainName(field);
  const isBonus = isBonusTerrainTile(field, terrainBaseTypes);
  const bonusMarker = field.bonusMarker
    ? BONUS_MARKER_META[field.bonusMarker]
    : undefined;
  const building = catalogBuilding;
  // Ertrag auf diesem Feld rechnet das Backend (Koloniebilanz); ohne Wert gilt der Katalog.
  const fieldYield = field.yield ?? (building ? catalogYield(building) : null);
  const isHQ =
    field.buildingId != null &&
    [1, 800300535, 800300537].includes(field.buildingId);
  const integrityCurrent = field.integrity ?? building?.integrity ?? 0;
  const integrityMax = field.maxIntegrity ?? building?.integrity ?? 0;
  const integrityPercent =
    integrityMax > 0
      ? Math.round((integrityCurrent / integrityMax) * 100)
      : 100;
  const isHighDamage =
    integrityMax > 0 &&
    Math.round((100 / integrityMax) * integrityCurrent) < 50;
  const isRepairCandidate =
    field.buildingId != null &&
    !field.isBuilding &&
    integrityMax > 0 &&
    integrityCurrent < integrityMax;
  const repairPreviewKey = [
    colonyId,
    field.fieldIndex,
    field.buildingId,
    field.isBuilding,
    integrityCurrent,
    integrityMax,
    energyAvailable,
    ...Object.entries(storageAmounts)
      .sort(([a], [b]) => Number(a) - Number(b))
      .flat(),
  ].join(':');
  const runRepairPreview = useCallback(() => {
    const sequence = ++repairPreviewSequenceRef.current;
    setRepairError(null);
    setRepairPreview({ key: repairPreviewKey, status: 'loading' });
    const fetchPreview = onFetchRepairPreviewRef.current;
    if (!fetchPreview) {
      setRepairPreview({
        key: repairPreviewKey,
        status: 'failed',
        message: t('Reparaturvorschau nicht verfügbar'),
      });
      return;
    }
    void Promise.resolve()
      .then(() => fetchPreview(field.fieldIndex))
      .then((preview) => {
        if (sequence === repairPreviewSequenceRef.current) {
          setRepairPreview({
            key: repairPreviewKey,
            status: 'loaded',
            preview,
          });
        }
      })
      .catch((error: unknown) => {
        if (sequence === repairPreviewSequenceRef.current) {
          setRepairPreview({
            key: repairPreviewKey,
            status: 'failed',
            message: repairErrorMessage(error),
          });
        }
      });
  }, [field.fieldIndex, repairPreviewKey]);

  useEffect(() => {
    if (!isRepairCandidate || sandboxMode) {
      setRepairPreview(null);
      setRepairError(null);
      return;
    }
    runRepairPreview();
    return () => {
      repairPreviewSequenceRef.current += 1;
    };
  }, [isRepairCandidate, repairPreviewKey, runRepairPreview, sandboxMode]);

  const submitRepair = async () => {
    if (repairPendingRef.current) return;
    repairPendingRef.current = true;
    setRepairPending(true);
    setRepairError(null);
    try {
      if (!onRepairBuilding) {
        throw new Error(t('Reparatur nicht verfügbar'));
      }
      await onRepairBuilding(field.fieldIndex);
    } catch (error: unknown) {
      setRepairError(repairErrorMessage(error));
    } finally {
      repairPendingRef.current = false;
      setRepairPending(false);
    }
  };
  const [siteError, setSiteError] = useState<string | null>(null);
  const activateAfterBuild = field.activateAfterBuild ?? true;
  const submitActivateAfterBuild = async () => {
    setSiteError(null);
    try {
      await onSetActivateAfterBuild?.(field.fieldIndex, !activateAfterBuild);
    } catch (error: unknown) {
      setSiteError(repairErrorMessage(error));
    }
  };
  const availableUpgrades = field.availableUpgrades ?? [];
  const terraformOptions = getTerraformingOptionsForField(
    field,
    terraformingDefs,
    terrainBaseTypes,
  );
  const contextActions =
    !sandboxMode && building
      ? getBuildingContextActions(building.functions ?? [], field.isActive, {
          waste: wasteAvailability ?? {
            enabled: false,
            reason: t('Lagerfunktion nicht verfügbar'),
          },
        }).filter((action) => action.view !== 'waste' || !field.isBuilding)
      : [];
  const canOpenAcademy =
    !sandboxMode && building?.functions?.includes(800400001) && !field.isBuilding;

  const renderUpgradeCosts = (upgrade: ColonyFieldUpgrade) => {
    if (sandboxMode) return <span>{t('Sofort und kostenlos')}</span>;
    const rows: ReactNode[] = [];
    if (upgrade.energyCost > 0) {
      rows.push(
        <div
          key={`energy-${upgrade.id}`}
          className="flex items-center justify-between gap-2 text-xs"
        >
          <span className="text-swu-muted">{t('⚡ Energie')}</span>
          <span className="text-swu-primary">{upgrade.energyCost}</span>
        </div>,
      );
    }
    upgrade.costs
      .filter((cost) => cost.amount > 0)
      .forEach((cost) => {
        const commodity = commodityMap[cost.commodityId];
        rows.push(
          <div
            key={`${upgrade.id}-${cost.commodityId}`}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <span className="flex min-w-0 items-center gap-1.5 text-swu-muted">
              <img
                src={commodityImage(cost.commodityId)}
                alt=""
                className="h-4 w-4 object-contain"
                loading="lazy"
              />
              <span className="truncate">
                {commodity?.name ||
                  commodity?.nameShort ||
                  t('Ware #{{commodityId}}', { commodityId: cost.commodityId })}
              </span>
            </span>
            <span className="text-swu-primary">{cost.amount}</span>
          </div>,
        );
      });
    return rows;
  };

  // STU fieldAction.twig UPGRADE_OPTIONS: consequences, production and duration of the target.
  const renderUpgradeTarget = (target: BuildingDef, targetYield: ColonyFieldYieldDto) => {
    const rows: Array<{ key: string; label: ReactNode; value: number }> = [
      { key: 'workers', label: t('👤 Arbeiter'), value: -(target.bevUse || 0) },
      { key: 'housing', label: t('🏠 Wohnraum'), value: partTotal(targetYield.housing) },
      { key: 'storage', label: t('📦 Lager'), value: target.bonuses.storage },
      { key: 'energy', label: t('⚡ Energie'), value: partTotal(targetYield.energy) },
      ...targetYield.production.map((output) => ({
        key: `commodity-${output.commodityId}`,
        label: (
          <span className="flex min-w-0 items-center gap-1.5">
            <img
              src={commodityImage(output.commodityId)}
              alt=""
              className="h-4 w-4 object-contain"
              loading="lazy"
            />
            <span className="truncate">
              {commodityMap[output.commodityId]?.name ||
                t('Ware #{{commodityId}}', { commodityId: output.commodityId })}
            </span>
          </span>
        ),
        value: lineTotal(output),
      })),
    ].filter((row) => row.value !== 0);
    return (
      <div className="space-y-1 border-t border-swu-border/30 pt-1 text-xs">
        <div className="text-[10px] font-bold uppercase tracking-wide text-swu-muted">
          {t('Zielgebäude')}
        </div>
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-2"
          >
            <span className="text-swu-muted">{row.label}</span>
            <span className={row.value < 0 ? 'text-red-400' : 'text-green-400'}>
              {formatSignedAmount(row.value)}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2">
          <span className="text-swu-muted">{t('Dauer')}</span>
          <span className="text-swu-primary">
            {formatDuration(target.costs.buildTime || 0)}
          </span>
        </div>
      </div>
    );
  };

  const activeTerraforming = field.terraformingId
    ? terraformingDefs.find((option) => option.id === field.terraformingId)
    : undefined;
  const currentRepairPreview =
    repairPreview?.key === repairPreviewKey ? repairPreview : null;
  const repairPlan =
    currentRepairPreview?.status === 'loaded'
      ? currentRepairPreview.preview.fields.find(
          (plan) => plan.fieldIndex === field.fieldIndex,
        )
      : undefined;
  const hasLocalRepairShortage = repairPlan
    ? hasRepairCostShortage({
        energyCost: repairPlan.energyCost,
        costs: repairPlan.costs,
        energyAvailable,
        storageAmounts,
      })
    : true;
  const activeTerraformingProgress = activeTerraforming?.duration
    ? Math.max(
        0,
        Math.min(
          100,
          ((activeTerraforming.duration -
            Math.max(
              0,
              new Date(field.terraformingFinishesAt ?? 0).getTime() -
                Date.now(),
            ) /
              1000) /
            activeTerraforming.duration) *
            100,
        ),
      )
    : 0;

  return (
    <div
      data-testid="field-dialog-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="colony-field-dialog-title"
        className="max-h-[calc(100vh-1.5rem)] w-full max-w-xl overflow-y-auto rounded border border-swu-border bg-swu-surface px-4 py-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2
              id="colony-field-dialog-title"
              className="text-base font-bold text-swu-primary"
            >
              {t('Feld {{fieldIndex}} - Informationen', { fieldIndex: field.fieldIndex })}
            </h2>
            <div className="text-xs text-swu-muted">
              {field.layer === 'ORBIT'
                ? t('Orbit')
                : field.layer === 'UNDERGROUND'
                  ? t('Untergrund')
                  : t('Oberfläche')}{' '}
              · {terrain}
              {isBonus && (
                <span className="ml-1 text-yellow-400">{t('★ Bonusfeld')}</span>
              )}
            </div>
            {bonusMarker && (
              <div
                className={`mt-1 text-xs ${field.bonusMarkerActive === false ? 'text-swu-muted' : 'text-yellow-400'}`}
              >
                {bonusMarker.emoji}{' '}
                {bonusMarkerDescription(
                  bonusMarker,
                  field.bonusMarkerActive !== false,
                )}
              </div>
            )}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="text-sm text-swu-muted hover:text-swu-primary"
            aria-label={t('Dialog schließen')}
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {building ? (
            <>
              <div className="flex items-center gap-3">
                <img
                  src={buildingImage(
                    building.id,
                    timeState,
                    buildingArtContextForField(field),
                  )}
                  alt=""
                  className="h-16 w-16 shrink-0 object-contain"
                  loading="lazy"
                />
                <div className="min-w-0">
                  <div className="truncate text-base font-bold text-swu-primary">
                    {building.name}
                  </div>
                  <div
                    className={`text-[10px] font-bold ${field.isActive ? 'text-green-400' : 'text-red-400'}`}
                  >
                    {field.isBuilding
                      ? t('IM BAU')
                      : field.isActive
                        ? t('AKTIV')
                        : t('DEAKTIVIERT')}
                  </div>
                  {integrityMax > 0 && (
                    <div
                      className={
                        integrityPercent < 50
                          ? 'text-xs text-orange-400'
                          : 'text-xs text-swu-muted'
                      }
                    >
                      <span>
                        {t('Integrität: {{integrityCurrent}}/{{integrityMax}}', { integrityCurrent, integrityMax })}
                      </span>{' '}
                      ({integrityPercent}%)
                    </div>
                  )}
                </div>
              </div>

              {fieldYield && ((building.bevUse || 0) > 0 ||
                partTotal(fieldYield.housing) > 0 ||
                building.bonuses.storage !== 0) && (
                <Section title={t('Auswirkungen')}>
                  <div className="space-y-1 text-sm">
                    {(building.bevUse || 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-swu-muted">{t('👤 Arbeiter')}</span>
                        <span className="text-red-400">-{building.bevUse}</span>
                      </div>
                    )}
                    {partTotal(fieldYield.housing) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-swu-muted">{t('🏠 Wohnraum')}</span>
                        <span className="text-green-400">
                          +{partTotal(fieldYield.housing)}
                        </span>
                      </div>
                    )}
                    {building.bonuses.storage !== 0 && (
                      <div className="flex justify-between">
                        <span className="text-swu-muted">{t('📦 Lager')}</span>
                        <span
                          className={
                            building.bonuses.storage > 0
                              ? 'text-green-400'
                              : 'text-red-400'
                          }
                        >
                          {formatSignedAmount(building.bonuses.storage)}
                        </span>
                      </div>
                    )}
                  </div>
                </Section>
              )}

              {fieldYield && (partTotal(fieldYield.energy) !== 0 ||
                fieldYield.production.length > 0) && (
                <Section title={t('Produktion')}>
                  <div className="space-y-1 text-sm">
                    {partTotal(fieldYield.energy) !== 0 && (
                      <div className="flex justify-between">
                        <span className="text-swu-muted">{t('⚡ Energie')}</span>
                        <span
                          className={
                            partTotal(fieldYield.energy) < 0
                              ? 'text-red-400'
                              : 'text-green-400'
                          }
                        >
                          {formatSignedAmount(partTotal(fieldYield.energy))}
                        </span>
                      </div>
                    )}
                    {fieldYield.production.map((p) => (
                      <div
                        key={p.commodityId}
                        className="flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onFilterBuildMenuByCommodity(p.commodityId)
                          }
                          className="flex min-w-0 items-center gap-1.5 text-left text-swu-muted hover:text-swu-accent"
                          title={t('Baumenü nach \'{{name}}\' filtern', { name: commodityMap[p.commodityId]?.name || t('Ware #{{commodityId}}', { commodityId: p.commodityId }) })}
                        >
                          <img
                            src={commodityImage(p.commodityId)}
                            alt=""
                            className="h-4 w-4 object-contain"
                            loading="lazy"
                          />
                          <span className="truncate">
                            {commodityMap[p.commodityId]?.name || '?'}
                          </span>
                        </button>
                        <span
                          className={
                            lineTotal(p) - p.boost - p.bugHunter < 0 ? 'text-red-400' : 'text-green-400'
                          }
                        >
                          {formatSignedAmount(lineTotal(p) - p.boost - p.bugHunter)}
                          {p.boost + p.bugHunter !== 0 && (
                            <span
                              className="ml-1 text-swu-warning"
                              title={[
                                p.boost !== 0 && productionBoost
                                  ? t('Startboost {{factor}}', { factor: formatBoostFactor(productionBoost.factor) })
                                  : null,
                                p.bugHunter !== 0 ? t('Kammerjäger') : null,
                              ]
                                .filter(Boolean)
                                .join(', ')}
                            >
                              ({formatSignedAmount(p.boost + p.bugHunter)})
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {([false, true] as const).map((downgrade) => {
                const label = downgrade ? t('Downgrade') : t('Upgrade');
                const options = availableUpgrades.filter(
                  (upgrade) => !!upgrade.downgrade === downgrade,
                );
                if (options.length === 0) return null;
                return (
                  <Section key={label} title={downgrade ? t('Downgrades') : t('Upgrades')}>
                    <div className="space-y-2">
                      {options.map((upgrade) => {
                        const targetBuilding =
                          buildingMap[upgrade.toBuildingId];
                        if (!targetBuilding) return null;
                        return (
                          <div
                            key={upgrade.id}
                            className="rounded border border-swu-border/50 bg-swu-bg/30 p-2 space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-swu-accent">
                                {targetBuilding.name}
                              </span>
                              <button
                                type="button"
                                disabled={pendingActions.has(
                                  `upgrade-${upgrade.id}`,
                                )}
                                onClick={() =>
                                  runAction(`upgrade-${upgrade.id}`, () =>
                                    onUpgrade(field.fieldIndex, upgrade.id),
                                  )
                                }
                                aria-label={t('{{label}} auf {{name}}', { label, name: targetBuilding.name })}
                                className="rounded border border-swu-accent/40 bg-swu-accent/15 px-2.5 py-1.5 text-xs font-bold text-swu-accent hover:bg-swu-accent/25"
                              >
                                {label}
                              </button>
                            </div>
                            {upgrade.description && (
                              <div className="text-xs text-swu-muted">
                                {upgrade.description}
                              </div>
                            )}
                            <div className="space-y-1">
                              {renderUpgradeCosts(upgrade)}
                            </div>
                            {renderUpgradeTarget(
                              targetBuilding,
                              upgrade.yield ?? catalogYield(targetBuilding),
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </Section>
                );
              })}

              {contextActions.length > 0 && (
                <Section title={t('Gebäudefunktionen')}>
                  <div className="space-y-2">
                    {contextActions.map((action) => (
                      <div key={action.label}>
                        <button
                          type="button"
                          disabled={!action.enabled}
                          onClick={() =>
                            onOpenContext(action.view, action.functionId)
                          }
                          className="rounded border border-swu-accent/40 bg-swu-accent/15 px-3 py-1.5 text-xs font-bold text-swu-accent enabled:hover:bg-swu-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {action.label}
                        </button>
                        {action.reason && (
                          <span className="ml-2 text-xs text-red-400">
                            {action.reason}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {!sandboxMode && building.functions?.includes(800400015) && (
                <Section title={t('Lager')}>
                  <a
                    href="/database?view=commodity-overview"
                    className="inline-block rounded border border-swu-accent/40 bg-swu-accent/15 px-3 py-1.5 text-xs font-bold text-swu-accent hover:bg-swu-accent/25"
                  >
                    {t('Warenübersicht')}
                  </a>
                </Section>
              )}

              {canOpenAcademy && (
                <Section title={t('Gebäudefunktionen')}>
                  <button
                    type="button"
                    onClick={onOpenAcademy}
                    className="w-full rounded border border-swu-accent/40 bg-swu-accent/15 px-3 py-1.5 text-xs font-bold text-swu-accent hover:bg-swu-accent/25"
                  >
                    {t('Akademie')}
                  </button>
                </Section>
              )}

              {isRepairCandidate && !sandboxMode && (
                <Section title={t('Reparatur')}>
                  <div className="space-y-2">
                    {!currentRepairPreview ||
                    currentRepairPreview.status === 'loading' ? (
                      <div role="status" className="text-xs text-swu-muted">
                        {t('Reparaturvorschau wird geladen …')}
                      </div>
                    ) : currentRepairPreview.status === 'failed' ? (
                      <div className="space-y-2">
                        <p role="alert" className="text-xs text-red-400">
                          {t('Reparaturvorschau fehlgeschlagen: {{message}}', { message: currentRepairPreview.message })}
                        </p>
                        <button
                          type="button"
                          onClick={runRepairPreview}
                          className="rounded border border-swu-border px-2 py-1 text-xs text-swu-primary"
                        >
                          {t('Erneut versuchen')}
                        </button>
                      </div>
                    ) : !repairPlan ? (
                      <p role="alert" className="text-xs text-red-400">
                        {t('Für dieses Feld liegt keine Reparaturvorschau vor.')}
                      </p>
                    ) : (
                      <>
                        <RepairCostList
                          energyCost={repairPlan.energyCost}
                          costs={repairPlan.costs}
                          energyAvailable={energyAvailable}
                          storageAmounts={storageAmounts}
                          commodityMap={commodityMap}
                        />
                        {!repairPlan.repairable && repairPlan.reason && (
                          <p className="text-xs text-red-400">
                            {repairPlan.reason}
                          </p>
                        )}
                        {hasLocalRepairShortage && repairPlan.repairable && (
                          <p className="text-xs text-red-400">
                            {t('Waren- oder Energievorrat reicht für diese Reparatur nicht aus.')}
                          </p>
                        )}
                        {repairError && (
                          <p role="alert" className="text-xs text-red-400">
                            {repairError}
                          </p>
                        )}
                        <button
                          type="button"
                          disabled={
                            repairPending ||
                            !repairPlan.repairable ||
                            hasLocalRepairShortage
                          }
                          onClick={() => void submitRepair()}
                          className="rounded border border-green-500/50 bg-green-900/20 px-3 py-1.5 text-xs font-bold text-green-300 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {repairPending ? t('Wird repariert …') : t('Reparieren')}
                        </button>
                      </>
                    )}
                  </div>
                </Section>
              )}

              {field.isBuilding && (
                <Section title={t('Baustelle')}>
                  <div className="space-y-2 text-sm">
                    <div className="text-swu-primary">{building.name}</div>
                    {field.buildProgressPercent != null && (
                      <div>
                        <div
                          role="progressbar"
                          aria-label={t('Baufortschritt')}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={field.buildProgressPercent}
                          className="h-2 overflow-hidden rounded bg-swu-border/40"
                        >
                          <div
                            className="h-full bg-cyan-400"
                            style={{ width: `${field.buildProgressPercent}%` }}
                          />
                        </div>
                        <div className="mt-1 text-center text-xs text-swu-muted">
                          {field.buildProgressPercent} %
                        </div>
                      </div>
                    )}
                    <div className="text-xs text-swu-muted">
                      {t('Fertigstellung: {{value}}', { value: field.buildFinishesAt
                        ? new Date(field.buildFinishesAt).toLocaleString(
                            localeTag(),
                            {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            },
                          )
                        : '?' })}
                    </div>
                    <div className="text-xs text-swu-muted">
                      {activateAfterBuild
                        ? t('wird nach dem Bau aktiviert')
                        : t('wird nach dem Bau deaktiviert')}
                    </div>
                    {onSetActivateAfterBuild && !sandboxMode && (
                      <button
                        type="button"
                        disabled={pendingActions.has('site-activation')}
                        onClick={() =>
                          runAction('site-activation', submitActivateAfterBuild)
                        }
                        className="rounded border border-swu-border px-3 py-1.5 text-xs font-bold text-swu-primary"
                      >
                        {activateAfterBuild
                          ? t('Nach Bau deaktivieren')
                          : t('Nach Bau aktivieren')}
                      </button>
                    )}
                    {siteError && (
                      <div role="alert" className="text-xs text-red-400">
                        {siteError}
                      </div>
                    )}
                  </div>
                </Section>
              )}

              {!isHQ && !field.isBuilding && (
                <Section title={t('Aktionen')}>
                  <div className="flex flex-wrap gap-2">
                    {(!isHighDamage || field.isActive) && (
                      <button
                        type="button"
                        disabled={pendingActions.has('toggle')}
                        onClick={() =>
                          runAction('toggle', () => onToggle(field.fieldIndex))
                        }
                        className={`rounded border px-3 py-1.5 text-xs font-bold ${field.isActive ? 'border-yellow-500/50 bg-yellow-900/20 text-yellow-400' : 'border-green-500/50 bg-green-900/20 text-green-400'}`}
                      >
                        {field.isActive ? t('Deaktivieren') : t('Aktivieren')}
                      </button>
                    )}
                    {isHighDamage && !field.isActive && (
                      <span
                        role="status"
                        className="self-center text-xs text-amber-300"
                      >
                        {t('Stark beschädigt – kann nicht aktiviert werden')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          !pendingActionsRef.current.has('demolish') &&
                          window.confirm(t('Gebäude wirklich demontieren?'))
                        ) {
                          runAction('demolish', () =>
                            onDemolish(field.fieldIndex),
                          );
                        }
                      }}
                      disabled={pendingActions.has('demolish')}
                      className="rounded border border-red-500/50 bg-red-900/20 px-3 py-1.5 text-xs font-bold text-red-400"
                    >
                      {t('Demontieren')}
                    </button>
                  </div>
                </Section>
              )}
            </>
          ) : (
            <Section title={t('Freies Feld')}>
              <div className="flex items-center gap-3">
                <img
                  src={colonyFieldTileImage(
                    field.terrainTileId ?? field.fieldType,
                    timeState,
                  )}
                  alt={terrain}
                  className="h-14 w-14 border border-swu-border/60 object-cover"
                  loading="lazy"
                />
                <div>
                  <div className="font-bold text-swu-primary">
                    {terrain}
                  </div>
                  <div className="text-xs text-swu-muted">
                    {t('Dieses Feld ist aktuell unbebaut.')}
                  </div>
                </div>
              </div>
            </Section>
          )}

          {!field.buildingId && (
            <Section title={t('Terraforming')}>
              {field.terraformingId ? (
                <div className="rounded border border-cyan-400/40 bg-cyan-950/20 p-3">
                  <div className="mb-2 text-center text-xs font-bold text-cyan-300">
                    {t('{{description}} läuft', { description: activeTerraforming?.description ?? t('Terraforming') })}
                  </div>
                  {activeTerraforming && (
                    <div className="flex items-center justify-center gap-3">
                      <img
                        src={colonyFieldTileImage(
                          activeTerraforming.fromFieldType,
                        )}
                        alt={t(FIELD_TYPE_NAMES[activeTerraforming.fromFieldType] ?? String(activeTerraforming.fromFieldType))}
                        className="h-12 w-12 border border-swu-border/60 object-cover"
                      />
                      <span
                        aria-hidden="true"
                        className="font-bold text-cyan-300"
                      >
                        →
                      </span>
                      <img
                        src={colonyFieldTileImage(
                          activeTerraforming.toFieldType,
                        )}
                        alt={t(FIELD_TYPE_NAMES[activeTerraforming.toFieldType] ?? String(activeTerraforming.toFieldType))}
                        className="h-12 w-12 border border-swu-border/60 object-cover"
                      />
                    </div>
                  )}
                  <div
                    role="progressbar"
                    aria-label={t('Terraforming-Fortschritt')}
                    aria-valuemin={0}
                    aria-valuenow={Math.round(activeTerraformingProgress)}
                    aria-valuemax={100}
                    className="mt-3 h-2 overflow-hidden border border-cyan-300/40 bg-swu-bg"
                  >
                    <div
                      className="h-full bg-cyan-400 transition-[width]"
                      style={{ width: `${activeTerraformingProgress}%` }}
                    />
                  </div>
                  <div className="mt-2 text-center text-xs text-swu-muted">
                    {t('Fertigstellung: {{value}}', { value: field.terraformingFinishesAt
                      ? new Date(field.terraformingFinishesAt).toLocaleString(
                          localeTag(),
                          {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          },
                        )
                      : '?' })}
                  </div>
                </div>
              ) : terraformOptions.length > 0 ? (
                <div className="space-y-3">
                  {terraformOptions.map((option) => (
                    <div
                      key={option.id}
                      className="overflow-hidden rounded border border-swu-border/70 bg-swu-bg/50"
                    >
                      <div className="border-b border-swu-border/60 bg-swu-surface px-3 py-1.5 text-center text-xs font-bold text-swu-primary">
                        {option.description}
                      </div>
                      <div className="grid grid-cols-[1fr_auto] gap-3 p-3">
                        <div className="flex min-w-0 flex-col items-center justify-center">
                          <div className="flex items-center justify-center gap-3">
                            <img
                              src={colonyFieldTileImage(option.fromFieldType)}
                              alt={t(FIELD_TYPE_NAMES[option.fromFieldType] ?? String(option.fromFieldType))}
                              className="h-12 w-12 border border-swu-border/60 object-cover"
                              loading="lazy"
                            />
                            <span
                              aria-hidden="true"
                              className="font-bold text-swu-primary"
                            >
                              →
                            </span>
                            <img
                              src={colonyFieldTileImage(option.toFieldType)}
                              alt={t(FIELD_TYPE_NAMES[option.toFieldType] ?? String(option.toFieldType))}
                              className="h-12 w-12 border border-swu-border/60 object-cover"
                              loading="lazy"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={pendingActions.has(
                              `terraform-${option.id}`,
                            )}
                            onClick={() =>
                              runAction(`terraform-${option.id}`, () =>
                                onTerraform(field.fieldIndex, option.id),
                              )
                            }
                            aria-label={option.description}
                            className="mt-3 border border-swu-accent/60 bg-swu-accent/15 px-3 py-1 text-xs font-bold text-swu-accent hover:bg-swu-accent/25 disabled:opacity-50"
                          >
                            {t('Durchführen')}
                          </button>
                          <div className="mt-1 text-center text-xs text-swu-muted">
                            {t('Dauer')}{' '}
                            <span className="font-bold text-swu-primary">
                              {sandboxMode
                                ? t('Sofort')
                                : formatDuration(option.duration)}
                            </span>
                          </div>
                          {field.hasDome &&
                            !isDomeTerrainTile(option.toFieldType) && (
                              <p
                                role="note"
                                className="mt-1 text-center text-xs text-orange-400"
                              >
                                {t('Die Kuppel geht dabei verloren.')}
                              </p>
                            )}
                        </div>
                        {!sandboxMode && (
                          <div className="min-w-20 border-l border-swu-border/40 pl-3 text-xs">
                            <div className="mb-1 font-bold text-swu-primary">
                              {t('Kosten')}
                            </div>
                            <div className="flex items-center gap-1 text-swu-primary">
                              <img
                                src="/assets/buttons/e_trans2.png"
                                alt={t('Energie')}
                                className="h-5 w-5 object-contain"
                                loading="lazy"
                              />
                              {option.energyCost}
                            </div>
                            {option.costs
                              .filter((cost) => cost.amount > 0)
                              .map((cost) => {
                                const commodity =
                                  commodityMap[cost.commodityId];
                                return (
                                  <div
                                    key={cost.commodityId}
                                    className="mt-1 flex items-center gap-1 text-swu-primary"
                                  >
                                    <img
                                      src={commodityImage(cost.commodityId)}
                                      alt={
                                        commodity?.name ||
                                        commodity?.nameShort ||
                                        t('Ware #{{commodityId}}', { commodityId: cost.commodityId })
                                      }
                                      title={
                                        commodity?.name ||
                                        commodity?.nameShort ||
                                        t('Ware #{{commodityId}}', { commodityId: cost.commodityId })
                                      }
                                      className="h-5 w-5 object-contain"
                                      loading="lazy"
                                    />
                                    {cost.amount}
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-swu-muted">
                  {t('Keine Optionen verfügbar.')}
                </div>
              )}
            </Section>
          )}

          {!sandboxMode && (field.wreckRepair || field.wreckRepaired) && (
            <Section title={t('Wrack')}>
              {field.wreckRepaired ? (
                <div className="text-xs text-swu-muted">
                  {t('Das Wrack wurde repariert. Der Jäger liegt im Inventar des Planeten und ist startbar.')}
                </div>
              ) : field.wreckRepairFinishesAt ? (
                <div className="rounded border border-sky-400/40 bg-sky-950/20 p-3 text-center text-xs">
                  <div className="font-bold text-sky-300">
                    {t('Wrack wird repariert')}
                  </div>
                  <div className="mt-1 text-swu-muted">
                    {t('Fertigstellung: {{value}}', { value: new Date(field.wreckRepairFinishesAt).toLocaleString(
                      localeTag(),
                      {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      },
                    ) })}
                  </div>
                </div>
              ) : (
                field.wreckRepair && (
                  <div className="grid grid-cols-[1fr_auto] gap-3 rounded border border-swu-border/70 bg-swu-bg/50 p-3">
                    <div className="flex min-w-0 flex-col items-center justify-center text-xs">
                      <div className="text-swu-muted">
                        {t('Schaden')}{' '}
                        <span className="font-bold text-swu-primary">
                          {field.wreckRepair.damage}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={pendingActions.has('wreck')}
                        onClick={() =>
                          runAction('wreck', () =>
                            onRepairWreck(field.fieldIndex),
                          )
                        }
                        className="mt-3 border border-swu-accent/60 bg-swu-accent/15 px-3 py-1 text-xs font-bold text-swu-accent hover:bg-swu-accent/25 disabled:opacity-50"
                      >
                        {t('Wrack reparieren')}
                      </button>
                      <div className="mt-1 text-center text-swu-muted">
                        {t('Dauer')}{' '}
                        <span className="font-bold text-swu-primary">
                          {formatDuration(
                            field.wreckRepair.durationMinutes * 60,
                          )}
                        </span>
                      </div>
                      <div className="mt-2 text-center text-swu-muted">
                        {t('Danach liegt ein zufälliger Jäger im Inventar.')}
                      </div>
                    </div>
                    <div className="min-w-20 border-l border-swu-border/40 pl-3 text-xs">
                      <div className="mb-1 font-bold text-swu-primary">
                        {t('Kosten')}
                      </div>
                      {field.wreckRepair.costs.map((cost) => {
                        const commodity = commodityMap[cost.commodityId];
                        return (
                          <div
                            key={cost.commodityId}
                            className="mt-1 flex items-center gap-1 text-swu-primary"
                          >
                            <img
                              src={commodityImage(cost.commodityId)}
                              alt={
                                commodity?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })
                              }
                              title={
                                commodity?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })
                              }
                              className="h-5 w-5 object-contain"
                              loading="lazy"
                            />
                            {cost.amount}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              )}
            </Section>
          )}

          {!sandboxMode && isDomeTerrainTile(field.terrainTileId) && (
            <Section title={t('Kuppel')}>
              {field.hasDome ? (
                <div className="flex items-center gap-3 text-xs">
                  <img
                    src={colonyDomeImage(field.terrainTileId!)}
                    alt=""
                    className="h-12 w-12 border border-swu-border/60 bg-swu-bg object-cover"
                  />
                  <span className="text-swu-muted">
                    {t('Das Feld ist überkuppelt und hat Atmosphäre. Alle Standard-Gebäude sind hier baubar.')}
                  </span>
                </div>
              ) : field.domeFinishesAt ? (
                <div className="rounded border border-sky-400/40 bg-sky-950/20 p-3 text-center text-xs">
                  <div className="font-bold text-sky-300">{t('Kuppel im Bau')}</div>
                  <div className="mt-1 text-swu-muted">
                    {t('Fertigstellung: {{value}}', { value: new Date(field.domeFinishesAt).toLocaleString(localeTag(), {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    }) })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_auto] gap-3 rounded border border-swu-border/70 bg-swu-bg/50 p-3">
                  <div className="flex min-w-0 flex-col items-center justify-center">
                    <img
                      src={colonyDomeImage(field.terrainTileId!)}
                      alt=""
                      className="h-12 w-12 border border-swu-border/60 bg-swu-bg object-cover"
                      loading="lazy"
                    />
                    <button
                      type="button"
                      disabled={pendingActions.has('dome')}
                      onClick={() =>
                        runAction('dome', () => onBuildDome(field.fieldIndex))
                      }
                      className="mt-3 border border-swu-accent/60 bg-swu-accent/15 px-3 py-1 text-xs font-bold text-swu-accent hover:bg-swu-accent/25 disabled:opacity-50"
                    >
                      {t('Kuppel bauen')}
                    </button>
                    <div className="mt-1 text-center text-xs text-swu-muted">
                      {t('Dauer')}{' '}
                      <span className="font-bold text-swu-primary">
                        {formatDuration(DOME_BUILD_SECONDS)}
                      </span>
                    </div>
                  </div>
                  <div className="min-w-20 border-l border-swu-border/40 pl-3 text-xs">
                    <div className="mb-1 font-bold text-swu-primary">
                      {t('Kosten')}
                    </div>
                    {DOME_COSTS.map((cost) => {
                      const commodity = commodityMap[cost.commodityId];
                      return (
                        <div
                          key={cost.commodityId}
                          className="mt-1 flex items-center gap-1 text-swu-primary"
                        >
                          <img
                            src={commodityImage(cost.commodityId)}
                            alt={commodity?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })}
                            title={
                              commodity?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })
                            }
                            className="h-5 w-5 object-contain"
                            loading="lazy"
                          />
                          {cost.amount}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Section>
          )}

          {!sandboxMode && !field.buildingId && (
            <button
              type="button"
              onClick={onOpenBuildMenu}
              className="w-full rounded border border-swu-accent/50 bg-swu-accent/15 px-3 py-2 text-xs font-bold text-swu-accent hover:bg-swu-accent/25"
            >
              {t('Baumenü öffnen')}
            </button>
          )}
          {children}
        </div>
      </section>
    </div>
  );
}

const partTotal = (part: { base: number; marker: number }) => part.base + part.marker;
const lineTotal = (line: ColonyFieldYieldDto['production'][number]) =>
  line.base + line.marker + line.boost + line.bugHunter;

/** Katalogwert ohne Feld- und Account-Anteile, solange das Backend keinen Ertrag geliefert hat. */
function catalogYield(building: BuildingDef): ColonyFieldYieldDto {
  return {
    energy: { base: building.epsProc || 0, marker: 0 },
    housing: { base: building.bevPro || 0, marker: 0 },
    production: building.production.map((output) => ({
      commodityId: output.commodityId,
      base: output.amount,
      marker: 0,
      boost: 0,
      bugHunter: 0,
    })),
  };
}
