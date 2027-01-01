import { useMemo, useState } from 'react';
import { moduleReactorLoad, shipReactorLoad, stripShipNameBbCode } from '@swuniverse/shared';
import { shipClassPortrait, shipModuleImage } from '../../../lib/assets';
import { shipyardDrydockImage } from '../../../lib/shipyard-assets';
import { Tooltip } from '../../../components/Tooltip';
import { FIGHTER_YARD_FUNCTION_ID } from '../colony-navigation';
import { formatBuildTime } from '../utils';
import type {
  ColonyDetailV2,
  CommodityDef,
  HangarRefitShip,
  ShipClassDef,
  ShipModuleSelection,
  ShipyardQueueMode,
} from '../types';
import { ShipName } from '../../../components/ShipName';
import { localeTag, t } from '../../../lib/i18n';

export type HangarLink = {
  active: boolean;
  onOpen: (
    view?: 'build' | 'start',
    yard?: 'airfield' | 'fighterYard',
  ) => void;
  startableCount: number;
};

type ShipyardView =
  | 'shipyardSelect'
  | 'yardActions'
  | 'buildSelection'
  | 'demolitionSelection'
  | 'repairSelection'
  | 'retrofitSelection'
  | 'moduleDesign';

const HULL_CATEGORY_LABELS: Record<string, string> = {
  get FIGHTER() { return t('Jäger'); },
  get ESCORT() { return t('Eskortschiff'); },
  get CORVETTE() { return t('Korvette'); },
  get FRIGATE() { return t('Fregatte'); },
  get CRUISER() { return t('Kreuzer'); },
  get DESTROYER() { return t('Zerstörer'); },
  get FREIGHTER() { return t('Frachter'); },
  get STATION() { return t('Station'); },
};

function hullCategoryLabel(category: string): string {
  return HULL_CATEGORY_LABELS[category] ?? category;
}

type DesignerMode = 'build' | 'retrofit';
/** A ship the yard can refit, in orbit or standing in the hangar. */
interface RetrofitTarget {
  id: number | string;
  name: string;
  shipClassId: number;
  info: string;
  modules: ReadonlyArray<{ slotId?: string | null; commodityId?: number | null }>;
  hangarShip?: HangarRefitShip;
}

type LayoutSlot = NonNullable<
  NonNullable<ColonyDetailV2['shipyard']['shipClassLayouts']>
>[number]['slots'][number];

export type ShipLayout = NonNullable<
  NonNullable<ColonyDetailV2['shipyard']['shipClassLayouts']>
>[number];

export type ShipModuleOption = NonNullable<
  ColonyDetailV2['availableShipModules']
>[number];
type ShipyardTypeKey = NonNullable<ShipModuleOption['shipyardType']>;

const shipyardTypeOrder: ShipyardTypeKey[] = [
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

const shipyardTypeLabels: Record<ShipyardTypeKey, string> = {
  get HULL() { return t('Hülle'); },
  get SHIELDS() { return t('Schilde'); },
  get COMPUTER() { return t('Computer'); },
  get SUBLIGHT_DRIVE() { return t('Antrieb'); },
  get SENSORS() { return t('Sensoren'); },
  get HYPERDRIVE() { return t('Hyperdrive'); },
  get REACTOR() { return t('Reaktor'); },
  get EPS() { return t('Energieleistung'); },
  get ENERGY_WEAPON() { return t('Energiewaffe'); },
  get TORPEDO_BANK() { return t('Torpedobank'); },
  get SPECIAL() { return t('Spezial'); },
};

const SHIPYARD_FUNCTION_LABELS: Record<number, string> = {
  get 800400026() { return t('Jäger-Hangar'); },
  get 800400027() { return t('Korvetten-Werft'); },
  get 800400028() { return t('Fregattenwerft'); },
  get 800400029() { return t('Kreuzer-Werft'); },
  get 800400013() { return t('MC-Kreuzer-Werft'); },
};

const SHIPYARD_FUNCTION_ORDER = [800400026, 800400027, 800400028, 800400029, 800400013];
// The fighter yard: hulls and launches go through the hangar, combat fighters also through the designer.
const isCombatFighter = (shipClass: ShipClassDef) =>
  shipClass.category === 'FIGHTER' && ['PULSE', 'STANDARD', 'TORPEDO'].includes(shipClass.role ?? '');
const SHIPYARD_FUNCTION_IDS = new Set(SHIPYARD_FUNCTION_ORDER);
/**
 * Workbees are built from resources only. The start freighters (Hawk 901,
 * Zeta 903) and first colony ships (1501, 1503) are built from resources at the
 * airfield and designed with level 1 modules once a spaceport (fighter yard)
 * exists.
 */
function getAllowedBuildingFunctionIds(shipClass: ShipClassDef): number[] {
  return shipClass.allowedBuildingFunctionIds ?? [];
}

function ShipyardSelectView({
  presentFunctionIds,
  activeFunctionIds,
  queue,
  buildplans,
  shipClasses,
  onSelectYard,
  hangar,
}: {
  hangar?: HangarLink;
  presentFunctionIds: number[];
  activeFunctionIds: number[];
  queue: NonNullable<ColonyDetailV2['shipBuildQueue']>;
  buildplans: NonNullable<ColonyDetailV2['buildplans']>;
  shipClasses: ShipClassDef[];
  onSelectYard: (functionId: number) => void;
}) {
  const sortedIds = useMemo(
    () =>
      [...presentFunctionIds].sort(
        (a, b) =>
          SHIPYARD_FUNCTION_ORDER.indexOf(a) -
          SHIPYARD_FUNCTION_ORDER.indexOf(b),
      ),
    [presentFunctionIds],
  );

  const getQueueCount = (functionId: number) =>
    queue.filter((job) => {
      const sc = shipClasses.find((c) => c.id === job.shipClassId);
      return sc
        ? getAllowedBuildingFunctionIds(sc).includes(functionId)
        : false;
    }).length;

  const getPlanCount = (functionId: number) =>
    buildplans.filter((plan) => {
      const sc = shipClasses.find((c) => c.id === plan.shipClassId);
      return sc
        ? getAllowedBuildingFunctionIds(sc).includes(functionId)
        : false;
    }).length;

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold text-swu-primary">{t('Werften')}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {sortedIds.map((functionId) => {
          const isActive = activeFunctionIds.includes(functionId);
          const label =
            SHIPYARD_FUNCTION_LABELS[functionId] ?? t('Werft #{{functionId}}', { functionId });
          const queueCount = getQueueCount(functionId);
          const planCount = getPlanCount(functionId);
          return (
            <div
              key={functionId}
              className={`rounded border px-3 py-3 space-y-2 ${
                isActive
                  ? 'border-swu-border bg-swu-surface'
                  : 'border-swu-border/30 bg-swu-surface/50 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-swu-primary">
                  {label}
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded ${
                    isActive
                      ? 'bg-green-500/10 text-green-400 border border-green-500/30'
                      : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
                  }`}
                >
                  {isActive ? t('aktiv') : t('inaktiv')}
                </span>
              </div>
              {(queueCount > 0 || planCount > 0) && (
                <div className="text-[10px] text-swu-muted">
                  {queueCount > 0 && (
                    <span>
                      {queueCount === 1 ? t('1 Job ·') : t('{{queueCount}} Jobs ·', { queueCount })}{' '}
                    </span>
                  )}
                  {planCount > 0 && (
                    <span>
                      {planCount === 1 ? t('1 Plan') : t('{{planCount}} Pläne', { planCount })}
                    </span>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => onSelectYard(functionId)}
                className="rounded border border-swu-accent/50 bg-swu-accent/10 px-2.5 py-1 text-[10px] font-semibold text-swu-accent hover:bg-swu-accent/20"
              >
                {t('Werft öffnen')}
              </button>
            </div>
          );
        })}
        {hangar && !sortedIds.includes(FIGHTER_YARD_FUNCTION_ID) && (
          <div
            className={`rounded border px-3 py-3 space-y-2 ${
              hangar.active
                ? 'border-swu-border bg-swu-surface'
                : 'border-swu-border/30 bg-swu-surface/50 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-swu-primary">
                {t('Jäger-Hangar')}
              </div>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  hangar.active
                    ? 'bg-green-500/10 text-green-400 border border-green-500/30'
                    : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30'
                }`}
              >
                {hangar.active ? t('aktiv') : t('inaktiv')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => hangar.onOpen()}
              disabled={!hangar.active}
              className="rounded border border-swu-accent/50 bg-swu-accent/10 px-2.5 py-1 text-[10px] font-semibold text-swu-accent hover:bg-swu-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('Hangar öffnen')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type PanelShipyardProps = {
  /** Open straight into this yard's actions (skips the yard overview). */
  initialYardFunctionId?: number | null;
  /** Jäger-Hangar entry shown next to the yards in the overview. */
  hangar?: HangarLink;
  shipyard?: ColonyDetailV2['shipyard'];
  shipClasses: ShipClassDef[];
  queue: NonNullable<ColonyDetailV2['shipBuildQueue']>;
  availableModules: NonNullable<ColonyDetailV2['availableShipModules']>;
  availableCrew: number;
  /** Current colony energy, shown against the hull's EPS cost. */
  availableEnergy?: number;
  /** Colony stock per commodity, to mark which saved-plan costs are covered. */
  storageAmounts?: Record<number, number>;
  commodityMap: Record<number, CommodityDef>;
  orbitShips: ColonyDetailV2['orbitShips'];
  buildplans: NonNullable<ColonyDetailV2['buildplans']>;
  onBuildShip: (
    sci: number,
    name: string,
    moduleSelections?: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onDisassembleShip: (shipId: number) => Promise<void> | void;
  onQueueShipRepair: (shipId: number) => Promise<void> | void;
  onQueueShipRetrofit: (
    shipId: number,
    moduleSelections: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  /** Ships standing in the hangar, and how to refit one of them. */
  hangarShips?: HangarRefitShip[];
  onQueueLandedRetrofit?: (
    ship: HangarRefitShip,
    moduleSelections: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onCancelShipyardQueue: (queueId: number) => Promise<void> | void;
  onReactivateShipyardQueue: (queueId: number) => Promise<void> | void;
  onCreateBuildplan: (
    shipClassId: number,
    name: string,
    moduleSelections?: ShipModuleSelection[],
  ) => Promise<void> | void;
  onRenameBuildplan: (planId: number, name: string) => Promise<void> | void;
  onDeleteBuildplan: (planId: number) => Promise<void> | void;
  onBuildFromBuildplan: (
    planId: number,
    name: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
};

const queueModeLabel: Record<ShipyardQueueMode, string> = {
  get BUILD() { return t('Bau'); },
  get REPAIR() { return t('Reparatur'); },
  get RETROFIT() { return t('Umrüstung'); },
};

const queueStatusLabel: Record<string, string> = {
  get QUEUED() { return t('läuft'); },
  get PAUSED() { return t('pausiert'); },
  get COMPLETED() { return t('fertig'); },
  get CANCELLED() { return t('abgebrochen'); },
};

function ShipyardSubHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
}) {
  return (
    <div className="flex items-center justify-between rounded border border-swu-border bg-swu-surface px-3 py-2">
      <div>
        <div className="text-sm font-semibold text-swu-primary">
          {title}{' '}
          <span className="text-xs font-normal text-swu-muted">
            · {subtitle}
          </span>
        </div>
        <div className="text-[10px] text-swu-muted">
          {t('Aktion der ausgewählten Werft. Nur passende Schiffe werden angezeigt.')}
        </div>
      </div>
      <button
        onClick={onBack}
        className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
      >
        {t('Zurück')}
      </button>
    </div>
  );
}

function summarizeSelections(
  slots: LayoutSlot[],
  moduleSelections: ShipModuleSelection[],
) {
  const selectedBySlot = new Map(
    moduleSelections.map((selection) => [
      selection.slotId,
      selection.commodityId,
    ]),
  );
  const grouped = new Map<
    ShipyardTypeKey,
    { selected: number; total: number }
  >();

  for (const slot of slots) {
    const type = slot.moduleCategory as ShipyardTypeKey;
    const current = grouped.get(type) ?? { selected: 0, total: 0 };
    current.total += 1;
    if (selectedBySlot.has(slot.slotId)) current.selected += 1;
    grouped.set(type, current);
  }

  return Array.from(grouped.entries())
    .sort(
      (a, b) =>
        shipyardTypeOrder.indexOf(a[0]) - shipyardTypeOrder.indexOf(b[0]),
    )
    .map(
      ([type, value]) =>
        `${shipyardTypeLabels[type]} ${value.selected}/${value.total}`,
    )
    .join(' · ');
}

function typeEmptyLabel(_type: ShipyardTypeKey) {
  return t('Keine Module verfügbar');
}

function getSpecialTypeLabel(
  slots: LayoutSlot[],
  moduleSelections: ShipModuleSelection[],
) {
  const specialSlots = slots.filter(
    (slot) => slot.moduleCategory === 'SPECIAL',
  );
  const selectedBySlot = new Set(
    moduleSelections.map((selection) => selection.slotId),
  );
  const selected = specialSlots.filter((slot) =>
    selectedBySlot.has(slot.slotId),
  ).length;
  return t('Spezial {{selected}} / {{total}}', { selected, total: specialSlots.length });
}

function moduleNameByCommodity(
  availableModules: ShipModuleOption[],
  commodityId: number,
) {
  return (
    availableModules.find((module) => module.commodityId === commodityId)
      ?.displayName ?? t('Modul #{{commodityId}}', { commodityId })
  );
}

function retrofitChangeLabel(
  previousCommodityId: number | undefined,
  nextCommodityId: number | undefined,
) {
  if (previousCommodityId != null && nextCommodityId != null) {
    return previousCommodityId === nextCommodityId ? t('bleibt') : t('neu');
  }
  if (previousCommodityId != null) return t('wird entfernt');
  if (nextCommodityId != null) return t('neu');
  return t('leer');
}

function groupQueueModules(moduleNames: string[] = []) {
  if (moduleNames.length === 0) return t('Keine Module');
  return moduleNames.join(', ');
}

function buildModuleInventoryMap(availableModules: ShipModuleOption[]) {
  return availableModules.reduce<Record<number, number>>((acc, module) => {
    acc[module.commodityId] = module.amount;
    return acc;
  }, {});
}

/** Slot categories that take the hull's base module count (same list as the backend). */
const BASE_MODULE_SLOT_CATEGORIES = new Set([
  'HULL', 'SHIELDS', 'SUBLIGHT_DRIVE', 'REACTOR', 'COMPUTER', 'SENSORS', 'HYPERDRIVE', 'ENERGY_WEAPON', 'TORPEDO_BANK',
]);

/** What a saved plan needs against the colony stock: modules, base resources and energy. */
function checkBuildplanStock(
  plan: { moduleSelections?: ShipModuleSelection[] | null },
  layout: NonNullable<ColonyDetailV2['shipyard']['shipClassLayouts']>[number] | undefined,
  inventory: Record<number, number>,
  storage: Record<number, number>,
  energy: number | undefined,
) {
  const slotCategory = new Map((layout?.slots ?? []).map((slot) => [slot.slotId, slot.moduleCategory]));
  const need: Record<number, number> = {};
  for (const selection of plan.moduleSelections ?? []) {
    const multiplier = BASE_MODULE_SLOT_CATEGORIES.has(slotCategory.get(selection.slotId) ?? '')
      ? (layout?.baseModuleCount ?? 1)
      : 1;
    need[selection.commodityId] = (need[selection.commodityId] ?? 0) + multiplier;
  }
  const moduleIds = new Set(Object.keys(need).map(Number));
  const rawCosts = (layout?.hullBuildCosts ?? [])
    .filter((cost) => !moduleIds.has(cost.commodityId))
    .map((cost) => ({ ...cost, have: storage[cost.commodityId] ?? 0 }));
  const epsCost = layout?.baseStats?.epsCost ?? 0;
  const modulesOk = Object.entries(need).every(([id, amount]) => (inventory[Number(id)] ?? 0) >= amount);
  const rawOk = rawCosts.every((cost) => cost.have >= cost.amount);
  const energyOk = epsCost <= 0 || (energy ?? 0) >= epsCost;
  return { need, rawCosts, epsCost, modulesOk, rawOk, energyOk, canBuild: modulesOk && rawOk && energyOk };
}

function getUsedCommodityCounts(moduleSelections: ShipModuleSelection[]) {
  return moduleSelections.reduce<Record<number, number>>((acc, selection) => {
    acc[selection.commodityId] = (acc[selection.commodityId] ?? 0) + 1;
    return acc;
  }, {});
}

/** The ship hangar (formerly Shuttlerampe) is the one special module a hull may carry several times. */
function isHangarModule(moduleType: string) {
  return ['schiffshangar', 'shuttlerampe'].includes(moduleType.toLowerCase());
}

function sortModuleOptions(options: ShipModuleOption[]) {
  return [...options].sort((a, b) => {
    if (a.moduleClass !== b.moduleClass) return a.moduleClass - b.moduleClass;
    if (a.moduleLevel !== b.moduleLevel) return a.moduleLevel - b.moduleLevel;
    return a.displayName.localeCompare(b.displayName);
  });
}

/** Load of the chosen modules and what the reactor of this hull delivers (null: no limit). */
export function getReactorLoad(
  layout: Pick<ShipLayout, 'baseStats'> | null | undefined,
  availableModules: ShipModuleOption[],
  moduleSelections: ShipModuleSelection[],
) {
  const load = shipReactorLoad(
    moduleSelections.flatMap((selection) => availableModules.find((entry) => entry.commodityId === selection.commodityId) ?? []),
    layout?.baseStats?.standardLevel,
  );
  const limit = layout?.baseStats?.reactorLimit ?? null;
  return { load, limit, overloaded: limit !== null && load > limit };
}

function getSelectedModuleEffects(
  availableModules: ShipModuleOption[],
  moduleSelections: ShipModuleSelection[],
) {
  return moduleSelections.flatMap((selection) => {
    const module = availableModules.find(
      (entry) => entry.commodityId === selection.commodityId,
    );
    return module?.effects ?? [];
  });
}

type StatKey = 'hull' | 'shield' | 'sensorRange' | 'evadeChance' | 'warpdrive' | 'eps' | 'reactor';

export function getSelectedModuleDeltas(
  availableModules: ShipModuleOption[],
  moduleSelections: ShipModuleSelection[],
  base?: { baseHull?: number; fixedHull?: boolean; baseShield?: number; baseSensorRange?: number; damageFactor?: number; baseEvadeChance?: number; standardLevel?: number } | null,
) {
  const total: Partial<Record<StatKey, number>> & { weaponDamage?: number } = {};
  let bestSensor: number | null = null;
  let weaponDamage = 0;
  for (const selection of moduleSelections) {
    const module = availableModules.find((entry) => entry.commodityId === selection.commodityId);
    const deltas = module?.statDeltas ?? {};
    if (module?.shipyardType === 'SUBLIGHT_DRIVE') {
      // Relative to the hull: the standard drive (level = size) changes nothing, each level 10 %, plus the faction
      // bonus; whole numbers, rounded away from zero.
      const percent = 10 * (module.moduleLevel - (base?.standardLevel ?? module.moduleLevel)) + (deltas.evadeBonus ?? 0);
      const change = Math.ceil(((base?.baseEvadeChance ?? 0) * Math.abs(percent)) / 100);
      total.evadeChance = percent < 0 ? -change : change;
    }
    // Percent of the class value, 3 points more or less per level above or below the hull size (backend percentOfHull).
    const percentOf = (classValue: number | undefined, percent: number) =>
      Math.round(((classValue ?? 0) * Math.max(0, percent + 3 * ((module?.moduleLevel ?? 1) - Math.max(1, base?.standardLevel ?? module?.moduleLevel ?? 1)))) / 100);
    if (deltas.hullPercent && !base?.fixedHull) total.hull = (total.hull ?? 0) + percentOf(base?.baseHull, deltas.hullPercent);
    if (deltas.shieldPercent) total.shield = (total.shield ?? 0) + percentOf(base?.baseShield, deltas.shieldPercent);
    for (const [key, value] of Object.entries(deltas)) {
      if (key === 'hullPercent' || key === 'shieldPercent') continue;
      if (key === 'sensorRange') bestSensor = Math.max(bestSensor ?? 0, value ?? 0);
      else if (key === 'weaponDamage') weaponDamage += Math.round((value ?? 0) * (base?.damageFactor ?? 1));
      else if (key !== 'torpedoFactor' && key !== 'evadeBonus') total[key as StatKey] = (total[key as StatKey] ?? 0) + (value ?? 0);
    }
  }
  // The long range sensors reach as far as the best sensor module; a worse one than the standard is a worse ship.
  if (bestSensor !== null) total.sensorRange = bestSensor - (base?.baseSensorRange ?? 3);
  if (weaponDamage) total.weaponDamage = weaponDamage;
  return total;
}

/** The change a module choice makes, behind the base value: green with +, red with −. */
export function StatDelta({ value, suffix = '' }: { value?: number; suffix?: string }) {
  if (!value) return null;
  return (
    <span className={value > 0 ? 'ml-1 text-green-400' : 'ml-1 text-red-400'}>
      {value > 0 ? '+' : '−'}{Number(Math.abs(value).toFixed(1))}{suffix}
    </span>
  );
}

export function ShipHullDesigner({
  layout,
  shipClassKey,
  availableModules,
  moduleSelections,
  maxCrew,
  onChange,
}: {
  layout: ShipLayout;
  shipClassKey: string;
  availableModules: ShipModuleOption[];
  moduleSelections: ShipModuleSelection[];
  maxCrew: number;
  onChange: (next: ShipModuleSelection[]) => void;
}) {
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const classModules = useMemo(
    () =>
      availableModules.filter(
        (module) =>
          !module.compatibleShipClassIds ||
          module.compatibleShipClassIds.includes(layout.shipClassId),
      ),
    [availableModules, layout.shipClassId],
  );
  const inventoryMap = useMemo(
    () => buildModuleInventoryMap(availableModules),
    [availableModules],
  );
  const usedCounts = useMemo(
    () => getUsedCommodityCounts(moduleSelections),
    [moduleSelections],
  );
  const activeSlot = useMemo(
    () =>
      activeSlotId
        ? layout.slots.find((slot) => slot.slotId === activeSlotId)
        : undefined,
    [activeSlotId, layout.slots],
  );
  const activeType = activeSlot?.moduleCategory as ShipyardTypeKey | undefined;
  // A special module may appear only once per hull, the ship hangar is the exception.
  const takenSpecialTypes = useMemo(
    () =>
      new Set(
        moduleSelections
          .filter((selection) => selection.slotId !== activeSlotId)
          .filter((selection) => layout.slots.find((slot) => slot.slotId === selection.slotId)?.moduleCategory === 'SPECIAL')
          .map((selection) => classModules.find((module) => module.commodityId === selection.commodityId)?.moduleType)
          .filter((type): type is string => type != null),
      ),
    [moduleSelections, activeSlotId, layout.slots, classModules],
  );
  const activeModules = useMemo(
    () =>
      activeType
        ? sortModuleOptions(
            classModules.filter(
              (module) =>
                module.shipyardType === activeType &&
                !(activeType === 'SPECIAL' && !isHangarModule(module.moduleType) && takenSpecialTypes.has(module.moduleType)),
            ),
          )
        : [],
    [activeType, classModules, takenSpecialTypes],
  );
  const activeSelection = activeSlot
    ? moduleSelections.find(
        (selection) => selection.slotId === activeSlot.slotId,
      )
    : undefined;
  const activeSelectedModule = classModules.find(
    (module) => module.commodityId === activeSelection?.commodityId,
  );
  const requiredCrew = layout.baseStats?.baseCrew ?? 0;
  const standardLevel = layout.baseStats?.standardLevel;
  const reactor = getReactorLoad(layout, classModules, moduleSelections);
  const selectedEffects = getSelectedModuleEffects(
    classModules,
    moduleSelections,
  );

  const updateSlotSelection = (commodityId: number | null) => {
    if (!activeSlot) return;
    const withoutSlot = moduleSelections.filter(
      (selection) => selection.slotId !== activeSlot.slotId,
    );
    if (commodityId == null) {
      onChange(withoutSlot);
      return;
    }
    onChange([...withoutSlot, { slotId: activeSlot.slotId, commodityId }]);
  };

  const filledCount = layout.slots.filter((slot) =>
    moduleSelections.some((s) => s.slotId === slot.slotId),
  ).length;

  const baseStats = layout.baseStats;
  const deltas = getSelectedModuleDeltas(classModules, moduleSelections, baseStats);
  const hasMultiLauncher = moduleSelections.some(
    (selection) => (classModules.find((entry) => entry.commodityId === selection.commodityId)?.statDeltas?.torpedoFactor ?? 1) > 1,
  );

  const drydockImage = shipyardDrydockImage(shipClassKey);
  return (
    <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="space-y-3">
        {drydockImage && (
          <div className="relative overflow-hidden rounded border border-swu-border">
            <img
              src={drydockImage}
              alt={t('Trockendock')}
              className="w-full max-h-[10rem] lg:max-h-[16rem] object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#06111b] via-[#06111b]/20 to-transparent" />
          </div>
        )}

        {/* Crew / status summary */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-swu-muted px-1">
          <span>
            {t('Crew:')}{' '}
            <span
              className={
                requiredCrew > maxCrew ? 'text-red-400' : 'text-swu-primary'
              }
            >
              {requiredCrew}
            </span>
            /{maxCrew}
          </span>
          <span>
            {t('Module:')}{' '}<span className="text-swu-primary">{filledCount}</span>/
            {layout.slots.length}
          </span>
        </div>

        {/* Slot grid with inline expansion */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          {layout.slots
            .sort((a, b) => a.order - b.order)
            .flatMap((slot) => {
              const selection = moduleSelections.find(
                (s) => s.slotId === slot.slotId,
              );
              const selectedModule = selection
                ? classModules.find(
                    (m) => m.commodityId === selection.commodityId,
                  )
                : undefined;
              const isActive = activeSlotId === slot.slotId;
              const elements = [
                <button
                  key={slot.slotId}
                  type="button"
                  onClick={() => setActiveSlotId(isActive ? null : slot.slotId)}
                  className={`text-left rounded border px-2.5 py-2 transition-colors ${
                    isActive
                      ? 'border-swu-accent bg-swu-accent/10'
                      : selectedModule
                        ? 'border-swu-accent/30 bg-swu-surface hover:border-swu-accent/50'
                        : 'border-swu-border/40 bg-swu-surface hover:border-swu-accent/30'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-swu-muted">
                    {slot.label}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {selectedModule && (
                      <img src={shipModuleImage(selectedModule.commodityId)} alt="" className="size-6 shrink-0 object-contain" />
                    )}
                    <div
                      className={`text-xs font-semibold truncate ${selectedModule ? 'text-swu-primary' : 'text-swu-muted/50'}`}
                    >
                      {selectedModule ? selectedModule.displayName : t('— leer —')}
                    </div>
                  </div>
                </button>,
              ];
              if (isActive) {
                elements.push(
                  <div
                    key={`${slot.slotId}-picker`}
                    className="col-span-full rounded border border-swu-accent/30 bg-swu-surface overflow-hidden"
                  >
                    <div className="max-h-[14rem] overflow-y-auto divide-y divide-swu-border/20">
                      <button
                        type="button"
                        onClick={() => updateSlotSelection(null)}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                          !activeSelection
                            ? 'bg-swu-accent/10 text-swu-accent'
                            : 'text-swu-primary hover:bg-swu-bg/40'
                        }`}
                      >
                        <span className="font-semibold">{t('Leer lassen')}</span>
                        <span className="text-[10px] text-swu-muted">
                          {t('Kein Modul')}
                        </span>
                      </button>
                      {activeModules.map((module) => {
                        const used = usedCounts[module.commodityId] ?? 0;
                        const reservedByThis =
                          activeSelectedModule?.commodityId ===
                          module.commodityId
                            ? 1
                            : 0;
                        const remaining =
                          (inventoryMap[module.commodityId] ?? 0) -
                          used +
                          reservedByThis;
                        const isSelected =
                          activeSelectedModule?.commodityId ===
                          module.commodityId;
                        return (
                          <button
                            key={module.commodityId}
                            type="button"
                            onClick={() =>
                              updateSlotSelection(module.commodityId)
                            }
                            className={`w-full text-left px-3 py-2 transition-colors ${
                              isSelected
                                ? 'bg-swu-accent/10 text-swu-accent'
                                : 'text-swu-primary hover:bg-swu-bg/40'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <img src={shipModuleImage(module.commodityId)} alt="" className="size-6 shrink-0 object-contain" />
                              {module.displayName}
                            </div>
                            <div className="text-[10px] text-swu-muted mt-0.5">
                              {t('Reaktorlast {{load}} % · Lager', { load: moduleReactorLoad(module, standardLevel) })}{' '}
                              {remaining <= 0 ? (
                                <span className="text-amber-400">0</span>
                              ) : (
                                remaining
                              )}
                              {(module.effects ?? []).length > 0 && ` · ${(module.effects ?? []).join(', ')}`}
                            </div>
                          </button>
                        );
                      })}
                      {activeModules.length === 0 && (
                        <div className="px-3 py-2 text-[10px] text-swu-muted">
                          {t('Keine Module verfügbar')}
                        </div>
                      )}
                    </div>
                  </div>,
                );
              }
              return elements;
            })}
        </div>
      </div>

      {/* Right sidebar: Modulauswirkungen */}
      <div className="space-y-3 rounded border border-swu-border bg-swu-surface px-3 py-3 text-xs xl:self-start xl:sticky xl:top-4">
        <div>
          <div className="text-[10px] font-bold uppercase text-swu-muted">
            {t('Crew')}
          </div>
          <div className="mt-1 text-swu-primary">
            {t('benötigt {{requiredCrew}} / maximal {{maxCrew}}', { requiredCrew, maxCrew })}
          </div>
        </div>

        {reactor.limit !== null && (
          <div>
            <div className="text-[10px] font-bold uppercase text-swu-muted">
              {t('Reaktorlast')}
            </div>
            <div className={`mt-1 ${reactor.overloaded ? 'text-red-400' : 'text-swu-primary'}`}>
              {t('{{load}} von {{limit}} %', { load: reactor.load, limit: reactor.limit })}
            </div>
            <div
              role="progressbar"
              aria-label={t('Reaktorlast')}
              aria-valuemin={0}
              aria-valuemax={reactor.limit}
              aria-valuenow={Math.min(reactor.load, reactor.limit)}
              aria-valuetext={t('{{load}} von {{limit}} %', { load: reactor.load, limit: reactor.limit })}
              className="mt-1 h-1.5 overflow-hidden rounded bg-swu-bg"
            >
              <div
                className={`h-full ${reactor.overloaded ? 'bg-red-400' : 'bg-swu-accent'}`}
                style={{ width: `${Math.min(100, (reactor.load / reactor.limit) * 100)}%` }}
              />
            </div>
            {reactor.overloaded && (
              <div role="alert" className="mt-1 text-[10px] text-red-400">
                {t('Der Reaktor ist überlastet. Entferne ein Modul oder wähle ein sparsameres.')}
              </div>
            )}
          </div>
        )}

        {baseStats && (
          <div>
            <div className="text-[10px] font-bold uppercase text-swu-muted mb-1">
              {t('Basiswerte')}
            </div>
            <div className="space-y-0.5 text-[10px]">
              {baseStats.baseHull > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Hüllenstärke')}</span>
                  <span className="text-swu-primary">{baseStats.baseHull}<StatDelta value={deltas.hull} suffix="" /></span>
                </div>
              )}
              {baseStats.baseShield > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Schildkapazität')}</span>
                  <span className="text-swu-primary">
                    {baseStats.baseShield}
                  <StatDelta value={deltas.shield} suffix="" /></span>
                </div>
              )}
              {(deltas.weaponDamage ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Energiewaffenschaden')}</span>
                  <span className="text-swu-primary">0<StatDelta value={deltas.weaponDamage} /></span>
                </div>
              )}
              {hasMultiLauncher && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Torpedoleistung')}</span>
                  <span className="text-green-400" title={t('Mehrfachwerfer: es gibt einen Effekt, er wird nicht verraten')}>M</span>
                </div>
              )}
              {baseStats.baseSensorRange > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Sensorreichweite')}</span>
                  <span className="text-swu-primary">
                    {baseStats.baseSensorRange}
                  <StatDelta value={deltas.sensorRange} suffix="" /></span>
                </div>
              )}
              {baseStats.baseWarpdrive > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Hyperantrieb')}</span>
                  <span className="text-swu-primary">
                    {baseStats.baseWarpdrive}
                  <StatDelta value={deltas.warpdrive} suffix="" /></span>
                </div>
              )}
              {baseStats.baseReactor > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Reaktor')}</span>
                  <span className="text-swu-primary">
                    {baseStats.baseReactor}
                  <StatDelta value={deltas.reactor} suffix="" /></span>
                </div>
              )}
              {baseStats.baseEps > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Energieleistung')}</span>
                  <span className="text-swu-primary">{baseStats.baseEps}<StatDelta value={deltas.eps} suffix="" /></span>
                </div>
              )}
              {baseStats.baseEvadeChance > 0 && (
                <div className="flex justify-between">
                  <span className="text-swu-muted">{t('Ausweichchance')}</span>
                  <span className="text-swu-primary">
                    {baseStats.baseEvadeChance}%
                  <StatDelta value={deltas.evadeChance} suffix="%" /></span>
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <div className="text-[10px] font-bold uppercase text-swu-muted mb-1">
            {t('Modulauswirkungen')}
          </div>
          {selectedEffects.length > 0 ? (
            <ul className="space-y-0.5 text-[10px] text-swu-primary">
              {selectedEffects.map((effect, i) => (
                <li key={i} className="flex gap-1">
                  <span className="text-swu-accent">•</span>
                  <span>{effect}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-[10px] text-swu-muted">
              {t('Keine Module gewählt')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PanelShipyard({
  shipyard,
  shipClasses,
  queue,
  availableModules,
  availableCrew,
  availableEnergy,
  storageAmounts = {},
  commodityMap,
  orbitShips,
  buildplans,
  onBuildShip,
  onDisassembleShip,
  onQueueShipRepair,
  onQueueShipRetrofit,
  hangarShips = [],
  onQueueLandedRetrofit,
  onCancelShipyardQueue,
  onReactivateShipyardQueue,
  onCreateBuildplan,
  onRenameBuildplan,
  onDeleteBuildplan,
  onBuildFromBuildplan,
  initialYardFunctionId = null,
  hangar,
}: PanelShipyardProps) {
  const [view, setView] = useState<ShipyardView>(
    initialYardFunctionId != null ? 'yardActions' : 'shipyardSelect',
  );
  const [selectedShipyardFunctionId, setSelectedShipyardFunctionId] = useState<
    number | null
  >(initialYardFunctionId);
  const [designerMode, setDesignerMode] = useState<DesignerMode>('build');
  const [selectedClass, setSelectedClass] = useState<ShipClassDef | null>(null);
  const [shipName, setShipName] = useState('');
  const [buildPlanName, setBuildPlanName] = useState('');
  const [moduleSelections, setModuleSelections] = useState<
    ShipModuleSelection[]
  >([]);
  const [retrofitShipId, setRetrofitShipId] = useState<number | string | null>(null);
  const [building, setBuilding] = useState(false);
  const [busyShipyardAction, setBusyShipyardAction] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [buildplanShipNames, setBuildplanShipNames] = useState<
    Record<number, string>
  >({});
  const [renamingBuildplanId, setRenamingBuildplanId] = useState<number | null>(
    null,
  );
  const [renameBuildplanName, setRenameBuildplanName] = useState('');
  // Saved plan opened in the editor ("Bearbeiten & Bauen"); enables "Name ändern" there.
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);

  const shipLayouts = shipyard?.shipClassLayouts ?? [];
  const selectedLayout = selectedClass
    ? shipLayouts.find((layout) => layout.shipClassId === selectedClass.id)
    : undefined;
  const retrofitTargets: RetrofitTarget[] = [
    ...orbitShips.filter((ship) => ship.canRetrofit).map((ship) => ({
      id: ship.id,
      name: ship.name,
      shipClassId: ship.shipClassId,
      info: t('{{shipClassName}} · Hülle {{hull}}/{{hullMax}}', { shipClassName: ship.shipClassName ?? t('Klasse #{{shipClassId}}', { shipClassId: ship.shipClassId }), hull: ship.hull, hullMax: ship.hullMax }),
      modules: ship.modules ?? [],
    })),
    ...hangarShips.map((ship) => ({
      id: ship.key ?? `new-${ship.shipClassId}`,
      name: ship.name,
      shipClassId: ship.shipClassId,
      info: ship.key
        ? t('{{shipClassName}} · gelandet', { shipClassName: ship.shipClassName })
        : t('Neuer Rumpf mit Standardausrüstung ×{{amount}}', { amount: ship.amount }),
      modules: ship.modules,
      hangarShip: ship,
    })),
  ];
  const selectedShip =
    retrofitTargets.find((ship) => ship.id === retrofitShipId) ?? null;
  const fixedModuleSelections = useMemo(() => {
    if (!selectedLayout?.fixedModuleCommodityIds?.length) return [];
    const freeSlotsByType = new Map<ShipyardTypeKey, LayoutSlot[]>();
    for (const slot of selectedLayout.slots) {
      const slots = freeSlotsByType.get(slot.moduleCategory) ?? [];
      slots.push(slot);
      freeSlotsByType.set(slot.moduleCategory, slots);
    }
    const selections: ShipModuleSelection[] = [];
    for (const commodityId of selectedLayout.fixedModuleCommodityIds) {
      const module = availableModules.find(
        (entry) => entry.commodityId === commodityId,
      );
      if (!module?.shipyardType) continue;
      const slots = freeSlotsByType.get(module.shipyardType) ?? [];
      const slot = slots.shift();
      if (!slot) continue;
      selections.push({ slotId: slot.slotId, commodityId });
    }
    return selections;
  }, [availableModules, selectedLayout]);
  const isFixedLayout = fixedModuleSelections.length > 0;
  const isResourceOnlyFixedRump =
    selectedLayout?.resourceOnly === true;
  const designerModuleSelections = isFixedLayout
    ? fixedModuleSelections
    : moduleSelections;
  const designerOverloaded = !isFixedLayout && getReactorLoad(selectedLayout, availableModules, designerModuleSelections).overloaded;

  const activeShipyardIds = [
    ...(shipyard?.fighterActiveFunctionIds ?? []),
    ...(shipyard?.activeFunctionIds ?? []),
  ].filter((functionId) => SHIPYARD_FUNCTION_IDS.has(functionId));
  const presentShipyardIds = [
    ...(shipyard?.fighterPresentFunctionIds ?? []),
    ...(shipyard?.presentFunctionIds ?? []),
  ].filter((functionId) => SHIPYARD_FUNCTION_IDS.has(functionId));
  const shipyardActive = activeShipyardIds.length > 0;
  const selectedYardActive =
    selectedShipyardFunctionId != null &&
    activeShipyardIds.includes(selectedShipyardFunctionId);

  const runShipyardAction = async (
    key: string,
    action: () => Promise<void> | void,
  ) => {
    setBusyShipyardAction(key);
    setError(null);
    try {
      await action();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('Werftaktion fehlgeschlagen'));
    } finally {
      setBusyShipyardAction(null);
    }
  };

  const resetDesigner = () => {
    setView('shipyardSelect');
    setDesignerMode('build');
    setSelectedClass(null);
    setShipName('');
    setBuildPlanName('');
    setModuleSelections([]);
    setRetrofitShipId(null);
    setSelectedShipyardFunctionId(null);
  };

  const startBuildFlow = () => {
    setDesignerMode('build');
    setSelectedClass(null);
    setShipName('');
    setBuildPlanName('');
    setModuleSelections([]);
    setRetrofitShipId(null);
    setEditingPlanId(null);
    setRenamingBuildplanId(null);
    setView('buildSelection');
    setError(null);
  };

  const startBuildFromPlan = (planId: number) => {
    const plan = buildplans.find((entry) => entry.id === planId);
    if (!plan) return;
    const shipClass =
      shipClasses.find((entry) => entry.id === plan.shipClassId) ?? null;
    setDesignerMode('build');
    setSelectedClass(shipClass);
    setBuildPlanName(plan.name);
    setEditingPlanId(plan.id);
    setRenamingBuildplanId(null);
    setModuleSelections(plan.moduleSelections ?? []);
    setShipName(buildplanShipNames[planId]?.trim() || shipClass?.name || '');
    setRetrofitShipId(null);
    setView('moduleDesign');
  };

  const startRetrofitFlow = (shipId: number | string) => {
    const ship = retrofitTargets.find((entry) => entry.id === shipId);
    if (!ship) return;
    const shipClass =
      shipClasses.find((entry) => entry.id === ship.shipClassId) ?? null;
    const selections = ship.modules
      .filter((module) => module.slotId && module.commodityId != null)
      .map((module) => ({
        slotId: module.slotId as string,
        commodityId: module.commodityId as number,
      }));
    setDesignerMode('retrofit');
    setSelectedClass(shipClass);
    setBuildPlanName(t('{{name}} Umrüstung', { name: stripShipNameBbCode(ship.name) }));
    setShipName(ship.name);
    setModuleSelections(selections);
    setRetrofitShipId(ship.id);
    setEditingPlanId(null);
    setView('moduleDesign');
  };

  const handleBuild = async () => {
    if (!selectedClass || !shipName.trim()) return;
    setBuilding(true);
    setError(null);
    try {
      await onBuildShip(
        selectedClass.id,
        shipName.trim(),
        designerModuleSelections,
        buildPlanName.trim() || undefined,
        selectedShipyardFunctionId ?? undefined,
      );
      resetDesigner();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('Fehler'));
    } finally {
      setBuilding(false);
    }
  };

  const handleCreateBuildplan = async () => {
    if (!selectedClass || !buildPlanName.trim()) return;
    await runShipyardAction('create-buildplan', async () => {
      await onCreateBuildplan(
        selectedClass.id,
        buildPlanName.trim(),
        designerModuleSelections,
      );
    });
  };

  const handleRetrofit = async () => {
    if (!selectedShip) return;
    await runShipyardAction(`retrofit-${retrofitShipId}`, async () => {
      const order = [
        designerModuleSelections,
        buildPlanName.trim() || undefined,
        selectedShipyardFunctionId ?? undefined,
      ] as const;
      if (selectedShip.hangarShip) await onQueueLandedRetrofit?.(selectedShip.hangarShip, ...order);
      else await onQueueShipRetrofit(Number(selectedShip.id), ...order);
      resetDesigner();
    });
  };

  const startRenameBuildplan = (planId: number, currentName: string) => {
    setRenamingBuildplanId(planId);
    setRenameBuildplanName(currentName);
    setError(null);
  };

  const submitRenameBuildplan = (planId: number) =>
    runShipyardAction(`rename-plan-${planId}`, async () => {
      const name = renameBuildplanName.trim();
      await onRenameBuildplan(planId, name);
      setRenamingBuildplanId(null);
      if (planId === editingPlanId) setBuildPlanName(name);
    });

  const renderRenameForm = (planId: number) => (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="text"
        value={renameBuildplanName}
        onChange={(event) => setRenameBuildplanName(event.target.value)}
        aria-label={t('Neuer Bauplanname')}
        className="min-w-[8rem] flex-1 px-2 py-1 bg-swu-bg border border-swu-border rounded text-[10px] text-swu-primary"
      />
      <button
        type="button"
        onClick={() => submitRenameBuildplan(planId)}
        disabled={busyShipyardAction === `rename-plan-${planId}`}
        className="px-2 py-1 rounded bg-swu-primary/10 border border-swu-border text-[10px] text-swu-primary disabled:opacity-40"
      >
        {t('Speichern')}
      </button>
      <button
        type="button"
        onClick={() => {
          setRenamingBuildplanId(null);
          setError(null);
        }}
        className="px-2 py-1 rounded border border-swu-border text-[10px] text-swu-muted"
      >
        {t('Abbrechen')}
      </button>
    </div>
  );

  const buildplanShipName = (planId: number, fallback: string) =>
    buildplanShipNames[planId]?.trim() || fallback;

  const isShipClassCompatibleWithSelectedShipyard = (
    shipClass: ShipClassDef | null | undefined,
  ) => {
    if (!selectedShipyardFunctionId) return true;
    if (!shipClass) return false;
    return getAllowedBuildingFunctionIds(shipClass).includes(
      selectedShipyardFunctionId,
    );
  };

  const isFighterYard = selectedShipyardFunctionId === FIGHTER_YARD_FUNCTION_ID;
  // Shuttles, colony ships and series fighters (they have no layout) are only built as hulls in the fighter yard.
  const isDesignableInSelectedShipyard = (
    shipClass: ShipClassDef | null | undefined,
  ): shipClass is ShipClassDef =>
    !!shipClass &&
    isShipClassCompatibleWithSelectedShipyard(shipClass) &&
    (!isFighterYard ||
      (isCombatFighter(shipClass) &&
        shipLayouts.some((layout) => layout.shipClassId === shipClass.id)));
  const designableClasses = shipClasses.filter(
    (sc) => sc.unlocked !== false && sc.role !== 'WORKBEE' && isDesignableInSelectedShipyard(sc),
  );
  const selectedShipyardLabel = selectedShipyardFunctionId
    ? (SHIPYARD_FUNCTION_LABELS[selectedShipyardFunctionId] ??
      t('Werft #{{selectedShipyardFunctionId}}', { selectedShipyardFunctionId }))
    : t('Werft');
  const isShipCompatibleWithSelectedShipyard = (
    ship: (typeof orbitShips)[number],
  ) =>
    isShipClassCompatibleWithSelectedShipyard(
      shipClasses.find((entry) => entry.id === ship.shipClassId),
    );
  const orbitShipsForSelectedShipyard = selectedShipyardFunctionId
    ? orbitShips.filter(isShipCompatibleWithSelectedShipyard)
    : orbitShips;
  const repairableShipsForSelectedShipyard =
    orbitShipsForSelectedShipyard.filter((ship) => ship.canRepair);
  const retrofitShipsForSelectedShipyard = retrofitTargets.filter((ship) => {
    const shipClass = shipClasses.find((entry) => entry.id === ship.shipClassId);
    return isShipClassCompatibleWithSelectedShipyard(shipClass) &&
      (!isFighterYard || isDesignableInSelectedShipyard(shipClass));
  });
  const disassemblableShipsForSelectedShipyard =
    orbitShipsForSelectedShipyard.filter((ship) => ship.canDisassemble);
  const buildplansForSelectedShipyard = buildplans.filter((plan) =>
    isDesignableInSelectedShipyard(
      shipClasses.find((entry) => entry.id === plan.shipClassId),
    ),
  );
  const queueForSelectedShipyard = queue.filter((job) =>
    isShipClassCompatibleWithSelectedShipyard(
      shipClasses.find((entry) => entry.id === job.shipClassId),
    ),
  );
  const occupyingJob = queue.find(
    (job) =>
      job.buildingFunctionId != null &&
      job.buildingFunctionId === selectedShipyardFunctionId &&
      (job.mode ?? 'BUILD') !== 'REPAIR' &&
      (job.status === 'QUEUED' || job.status === 'PAUSED'),
  );
  const designerEpsCost = selectedLayout?.baseStats?.epsCost ?? 0;
  const repairStationActive =
    (shipyard?.repairActiveFunctionIds ?? []).length > 0;
  const repairStationPresent =
    (shipyard?.repairPresentFunctionIds ?? []).length > 0;

  return (
    <div className="space-y-3">
      {!shipyardActive && presentShipyardIds.length > 0 && (
        <div className="bg-yellow-500/10 border border-yellow-500/40 rounded px-3 py-2 text-[10px] text-yellow-400">
          {t('Werftgebäude ist vorhanden, aber nicht aktiv. Nur die Demontage ist möglich.')}
        </div>
      )}

      {view === 'shipyardSelect' && (
        <ShipyardSelectView
          presentFunctionIds={presentShipyardIds}
          activeFunctionIds={activeShipyardIds}
          queue={queue}
          buildplans={buildplans}
          shipClasses={shipClasses}
          hangar={hangar}
          onSelectYard={(functionId) => {
            setSelectedShipyardFunctionId(functionId);
            setView('yardActions');
            setError(null);
          }}
        />
      )}

      {view === 'yardActions' && selectedShipyardFunctionId && (
        <div className="space-y-3">
          <div className="rounded border border-swu-border bg-swu-surface px-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-lg font-semibold text-swu-primary">
                  {selectedShipyardLabel}
                </div>
                <div className="text-xs text-swu-muted">
                  {t('Wähle eine Werftaktion. Reparaturstationen sind keine eigenen Werften, sondern verbessern nur Schiffsreparaturen.')}
                </div>
                {repairStationActive ? (
                  <div className="text-[10px] text-cyan-300">
                    {t('Reparaturstation aktiv: halbe Reparaturkosten/-dauer und zusätzliche Reparaturkapazität.')}
                  </div>
                ) : repairStationPresent ? (
                  <div className="text-[10px] text-yellow-300">
                    {t('Reparaturstation vorhanden, aber nicht aktiv.')}
                  </div>
                ) : null}
                <div
                  className={`text-[10px] ${occupyingJob ? 'text-yellow-300' : 'text-swu-muted'}`}
                >
                  {occupyingJob ? (
                    <>
                      {t('Belegt: {{value}} „', { value: queueModeLabel[occupyingJob.mode ?? 'BUILD'] })}<ShipName name={occupyingJob.name} />{t('“ – Bau und Umrüstung nur nacheinander.')}
                    </>
                  ) : (
                    t('Frei: ein Bau- oder Umrüstauftrag möglich.')
                  )}
                </div>
                {queueForSelectedShipyard.length > 0 && (
                  <div className="text-[10px] text-swu-muted">
                    {queueForSelectedShipyard.length === 1
                      ? t('Warteschlange: 1 Job')
                      : t('Warteschlange: {{total}} Jobs', { total: queueForSelectedShipyard.length })}
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  setView('shipyardSelect');
                  setSelectedShipyardFunctionId(null);
                }}
                className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
              >
                {t('← Werften')}
              </button>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {isFighterYard && (
              <button
                type="button"
                onClick={() => hangar?.onOpen('build', 'fighterYard')}
                disabled={!hangar?.active}
                className="disabled:opacity-40 rounded border border-swu-accent/50 bg-swu-accent/10 px-4 py-3 text-left text-sm font-semibold text-swu-accent hover:bg-swu-accent/20"
              >
                {t('Rumpfbau')}
                <div className="mt-1 text-[10px] font-normal text-swu-muted">
                  {t('Fertige Rümpfe mit Standardausrüstung direkt aus Rohstoffen bauen.')}
                </div>
              </button>
            )}
            {(!isFighterYard || designableClasses.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setDesignerMode('build');
                  startBuildFlow();
                }}
                disabled={!selectedYardActive}
                title={selectedYardActive ? undefined : t('Werft ist deaktiviert – nur Demontage möglich')}
                className="disabled:opacity-40 rounded border border-swu-accent/50 bg-swu-accent/10 px-4 py-3 text-left text-sm font-semibold text-swu-accent hover:bg-swu-accent/20"
              >
                {t('Schiffbau')}
                <div className="mt-1 text-[10px] font-normal text-swu-muted">
                  {isFighterYard ? t('Jäger mit eigenen Modulen bauen.') : t('Rümpfe und Baupläne dieser Werftklasse bauen.')}
                </div>
              </button>
            )}
            <button
              type="button"
              onClick={() => setView('demolitionSelection')}
              className="rounded border border-red-400/40 bg-red-900/10 px-4 py-3 text-left text-sm font-semibold text-red-300 hover:border-red-400/70"
            >
              {t('Schiffdemontage')}
              <div className="mt-1 text-[10px] font-normal text-swu-muted">
                {disassemblableShipsForSelectedShipyard.length === 1
                  ? t('1 passendes Schiff verfügbar.')
                  : t('{{total}} passende Schiffe verfügbar.', { total: disassemblableShipsForSelectedShipyard.length })}
              </div>
            </button>
            {isFighterYard && (
              <button
                type="button"
                onClick={() => hangar?.onOpen('start', 'fighterYard')}
                disabled={!hangar?.active}
                className="disabled:opacity-40 rounded border border-cyan-400/40 bg-cyan-900/10 px-4 py-3 text-left text-sm font-semibold text-cyan-300 hover:border-cyan-400/70"
              >
                {t('Starten')}
                <div className="mt-1 text-[10px] font-normal text-swu-muted">
                  {t('{{startableCount}} startbare Rümpfe im Hangar. Reparatur erfolgt automatisch bei der Landung.', { startableCount: hangar?.startableCount ?? 0 })}
                </div>
              </button>
            )}
            {(!isFighterYard || designableClasses.length > 0 || repairableShipsForSelectedShipyard.length > 0) && (
              <button
                type="button"
                onClick={() => setView('repairSelection')}
                disabled={!selectedYardActive}
                title={selectedYardActive ? undefined : t('Werft ist deaktiviert – nur Demontage möglich')}
                className="disabled:opacity-40 rounded border border-cyan-400/40 bg-cyan-900/10 px-4 py-3 text-left text-sm font-semibold text-cyan-300 hover:border-cyan-400/70"
              >
                {t('Schiffsreparatur')}
                <div className="mt-1 text-[10px] font-normal text-swu-muted">
                  {repairableShipsForSelectedShipyard.length === 1
                    ? t('1 beschädigtes passendes Schiff.')
                    : t('{{total}} beschädigte passende Schiffe.', { total: repairableShipsForSelectedShipyard.length })}
                </div>
              </button>
            )}
            {(!isFighterYard || designableClasses.length > 0 || retrofitShipsForSelectedShipyard.length > 0) && (
              <button
                type="button"
                onClick={() => setView('retrofitSelection')}
                disabled={!selectedYardActive}
                title={selectedYardActive ? undefined : t('Werft ist deaktiviert – nur Demontage möglich')}
                className="disabled:opacity-40 rounded border border-swu-border bg-swu-surface px-4 py-3 text-left text-sm font-semibold text-swu-primary hover:border-swu-accent/40"
              >
                {t('Schiffsumrüstung')}
                <div className="mt-1 text-[10px] font-normal text-swu-muted">
                  {isFighterYard && retrofitShipsForSelectedShipyard.length === 0
                  ? t('Kein umrüstbarer Jäger im Hangar oder Orbit dieser Kolonie. Fähren und Frachter lassen sich nicht umrüsten.')
                  : retrofitShipsForSelectedShipyard.length === 1
                  ? t('1 passendes Schiff umrüstbar.')
                  : t('{{total}} passende Schiffe umrüstbar.', { total: retrofitShipsForSelectedShipyard.length })}
                </div>
              </button>
            )}
          </div>

          {queueForSelectedShipyard.length > 0 && (
            <div className="bg-swu-surface border border-swu-border rounded px-3 py-2">
              <div className="text-[10px] font-bold text-swu-muted uppercase mb-1">
                {t('Werftwarteschlange')}
              </div>
              <div className="space-y-1 text-xs">
                {queueForSelectedShipyard.map((job) => {
                  const mode = job.mode ?? 'BUILD';
                  const isPaused = job.status === 'PAUSED';
                  return (
                    <div
                      key={job.id}
                      className={`rounded border px-2 py-2 ${isPaused ? 'border-yellow-500/40 bg-yellow-500/5' : 'border-swu-border/20'}`}
                    >
                      <div className="flex justify-between gap-2">
                        <span className="text-swu-primary font-bold">
                          <span className="text-swu-accent mr-1">
                            {queueModeLabel[mode]}
                          </span>
                          {job.name}
                        </span>
                        <span className="text-swu-muted">
                          {new Date(job.finishesAt).toLocaleString(localeTag())}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {mode === 'REPAIR' && isPaused && (
                          <button
                            onClick={() =>
                              runShipyardAction(`reactivate-${job.id}`, () =>
                                onReactivateShipyardQueue(job.id),
                              )
                            }
                            disabled={
                              !job.canReactivate ||
                              busyShipyardAction === `reactivate-${job.id}`
                            }
                            className="px-2 py-0.5 rounded border border-swu-accent/60 bg-swu-accent/15 text-[10px] text-swu-accent disabled:opacity-40"
                          >
                            {t('Reaktivieren')}
                          </button>
                        )}
                        <button
                          onClick={() =>
                            runShipyardAction(`cancel-${job.id}`, () =>
                              onCancelShipyardQueue(job.id),
                            )
                          }
                          disabled={busyShipyardAction === `cancel-${job.id}`}
                          className="px-2 py-0.5 rounded border border-red-500/50 bg-red-900/20 text-[10px] text-red-300 disabled:opacity-40"
                        >
                          {t('Abbrechen')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {view === 'demolitionSelection' && selectedShipyardFunctionId && (
        <div className="space-y-3">
          <ShipyardSubHeader
            title={t('Schiffdemontage')}
            subtitle={selectedShipyardLabel}
            onBack={() => setView('yardActions')}
          />
          <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
            {disassemblableShipsForSelectedShipyard.length === 0 && (
              <div className="text-swu-muted">
                {t('Keine passenden demontierbaren Schiffe im Orbit.')}
              </div>
            )}
            {disassemblableShipsForSelectedShipyard.map((ship) => {
              const formatReturns = (
                items: Array<{ commodityId: number; amount: number }> = [],
              ) =>
                items.length > 0
                  ? items
                      .map(
                        (item) =>
                          `${item.amount} ${commodityMap[item.commodityId]?.name ?? t('Ware #{{commodityId}}', { commodityId: item.commodityId })}`,
                      )
                      .join(', ')
                  : t('keine');
              const reactorReturn = t('Reaktorladung: {{reactorFuel}}', { reactorFuel: formatReturns(ship.disassemblyReturns?.reactorFuel) });
              const torpedoReturn = t('Torpedos: {{torpedoes}}', { torpedoes: formatReturns(ship.disassemblyReturns?.torpedoes) });
              const lostCargo = ship.disassemblyReturns?.lostCargo ?? [];
              const lostCargoUnits = lostCargo.reduce(
                (sum, item) => sum + item.amount,
                0,
              );
              const lostCargoWarning = t('Die Fracht des Schiffs ({{lostCargoUnits}} Einheiten) geht bei der Demontage verloren', { lostCargoUnits });
              return (
                <div
                  key={ship.id}
                  className="flex items-center justify-between gap-3 border-b border-swu-border/20 pb-2 last:border-0 last:pb-0"
                >
                  <div>
                    <div className="font-bold text-swu-primary">
                      <ShipName name={ship.name} />
                    </div>
                    <div className="text-[10px] text-swu-muted">
                      {t('{{shipClassName}} · Crew {{crew}}/{{crewMax}} · Einige eingebaute Module werden zurückgeführt.', { shipClassName: ship.shipClassName ?? t('Klasse #{{shipClassId}}', { shipClassId: ship.shipClassId }), crew: ship.crew, crewMax: ship.crewMax })}
                    </div>
                    {lostCargoUnits > 0 && (
                      <div
                        role="alert"
                        className="mt-1 rounded border border-red-500/50 bg-red-900/20 px-2 py-1 text-[10px] text-red-300"
                      >
                        {lostCargoWarning}: {formatReturns(lostCargo)}
                      </div>
                    )}
                    <div className="text-[10px] text-swu-muted">
                      {reactorReturn}
                    </div>
                    <div className="text-[10px] text-swu-muted">
                      {torpedoReturn}
                    </div>
                    <div className="text-[10px] text-swu-muted">
                      {t('Rückgaben sind auf den freien Lagerplatz begrenzt. Keine Rumpfkostenerstattung. Demontage ist endgültig (20 Energie).')}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (
                        !window.confirm(
                          t('{{name}} wirklich demontieren?{{value}}\nEinige eingebaute Module.\n{{reactorReturn}}\n{{torpedoReturn}}\nBegrenzt auf freien Lagerplatz; keine Rumpfkostenerstattung. Kosten: 20 Energie.', { name: stripShipNameBbCode(ship.name), value: lostCargoUnits > 0 ? `\n${lostCargoWarning}: ${formatReturns(lostCargo)}.` : '', reactorReturn, torpedoReturn }),
                        )
                      )
                        return;
                      void runShipyardAction(`disassemble-${ship.id}`, () =>
                        onDisassembleShip(ship.id),
                      );
                    }}
                    disabled={busyShipyardAction === `disassemble-${ship.id}`}
                    className="rounded border border-red-500/50 bg-red-900/20 px-3 py-1 text-[10px] font-semibold text-red-300 disabled:opacity-40"
                  >
                    {t('Demontieren')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'repairSelection' && selectedShipyardFunctionId && (
        <div className="space-y-3">
          <ShipyardSubHeader
            title={t('Schiffsreparatur')}
            subtitle={selectedShipyardLabel}
            onBack={() => setView('yardActions')}
          />
          <div className="rounded border border-swu-border/50 bg-swu-bg/30 px-3 py-2 text-[10px] text-swu-muted">
            {t('Material wird je Reparaturschritt verbraucht; fehlende Ersatzteile pausieren den Auftrag. Abgebrochene Aufträge verursachen keine Vorabkosten.')}
          </div>
          {(repairStationActive || repairStationPresent) && (
            <div
              className={`rounded border px-3 py-2 text-[10px] ${repairStationActive ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300' : 'border-yellow-500/40 bg-yellow-500/10 text-yellow-300'}`}
            >
              {repairStationActive
                ? t('Reparaturstation aktiv: Reparaturen laufen schneller, günstiger und mit zusätzlicher Kapazität.')
                : t('Reparaturstation vorhanden, aber inaktiv: Reparaturen laufen ohne Stationsbonus.')}
            </div>
          )}
          <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
            {repairableShipsForSelectedShipyard.length === 0 && (
              <div className="text-swu-muted">
                {t('Keine beschädigten passenden Schiffe im Orbit.')}
              </div>
            )}
            {repairableShipsForSelectedShipyard.map((ship) => (
              <div
                key={ship.id}
                className="flex items-center justify-between gap-3 border-b border-swu-border/20 pb-2 last:border-0 last:pb-0"
              >
                <div>
                  <div className="font-bold text-swu-primary">
                    <ShipName name={ship.name} />
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {t('Hülle {{hull}}/{{hullMax}} · Schaden {{hullDamage}} · Module beschädigt {{damagedModules}}', { hull: ship.hull, hullMax: ship.hullMax, hullDamage: ship.damageSummary?.hullDamage ?? 0, damagedModules: ship.damageSummary?.damagedModules ?? 0 })}
                  </div>
                </div>
                <button
                  onClick={() =>
                    runShipyardAction(`repair-${ship.id}`, () =>
                      onQueueShipRepair(ship.id),
                    )
                  }
                  disabled={busyShipyardAction === `repair-${ship.id}`}
                  className="rounded border border-cyan-400/50 bg-cyan-900/20 px-3 py-1 text-[10px] font-semibold text-cyan-300 disabled:opacity-40"
                >
                  {t('Reparieren')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'retrofitSelection' && selectedShipyardFunctionId && (
        <div className="space-y-3">
          <ShipyardSubHeader
            title={t('Schiffsumrüstung')}
            subtitle={selectedShipyardLabel}
            onBack={() => setView('yardActions')}
          />
          <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
            {retrofitShipsForSelectedShipyard.length === 0 && (
              <div className="text-swu-muted">
                {t('Keine passenden umrüstbaren Schiffe im Hangar oder Orbit.')}
              </div>
            )}
            {retrofitShipsForSelectedShipyard.map((ship) => (
              <div
                key={ship.id}
                className="flex items-center justify-between gap-3 border-b border-swu-border/20 pb-2 last:border-0 last:pb-0"
              >
                <div>
                  <div className="font-bold text-swu-primary">
                    <ShipName name={ship.name} />
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {ship.info}
                  </div>
                </div>
                <button
                  onClick={() => startRetrofitFlow(ship.id)}
                  disabled={busyShipyardAction === `retrofit-${ship.id}`}
                  className="rounded border border-swu-primary/50 bg-swu-primary/10 px-3 py-1 text-[10px] font-semibold text-swu-primary disabled:opacity-40"
                >
                  {t('Umrüsten')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {view === 'buildSelection' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded border border-swu-border bg-swu-surface px-3 py-2">
            <div>
              <div className="text-sm font-semibold text-swu-primary">
                {t('Rumpf auswählen')}
                {selectedShipyardFunctionId && (
                  <span className="ml-2 text-xs font-normal text-swu-muted">
                    {SHIPYARD_FUNCTION_LABELS[selectedShipyardFunctionId] ?? ''}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-swu-muted">
                {t('Wähle einen erforschten Rumpf. Reine Ressourcenrümpfe werden direkt ohne Moduldesigner gebaut.')}
              </div>
            </div>
            <button
              onClick={() => setView(selectedShipyardFunctionId ? 'yardActions' : 'shipyardSelect')}
              className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
            >
              {t('Zurück')}
            </button>
          </div>
          {buildplansForSelectedShipyard.length > 0 && (
            <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs space-y-2">
              <div className="text-[10px] font-bold text-swu-muted uppercase">
                {t('Baupläne dieser Werft')}
              </div>
              {error && <p className="text-[10px] text-red-400">{error}</p>}
              {buildplansForSelectedShipyard.map((plan) => {
                const shipClass = shipClasses.find(
                  (sc) => sc.id === plan.shipClassId,
                );
                const defaultShipName =
                  shipClass?.name ?? t('Schiff #{{shipClassId}}', { shipClassId: plan.shipClassId });
                const stock = checkBuildplanStock(
                  plan,
                  shipLayouts.find((layout) => layout.shipClassId === plan.shipClassId),
                  buildModuleInventoryMap(availableModules),
                  storageAmounts,
                  availableEnergy,
                );
                const stockClass = (ok: boolean) => (ok ? 'text-green-400' : 'text-red-400');
                const missingReasons = [
                  !stock.modulesOk && t('Module fehlen'),
                  !stock.rawOk && t('Rohstoffe fehlen'),
                  !stock.energyOk && t('Energie fehlt'),
                ].filter(Boolean);
                return (
                  <div
                    key={plan.id}
                    className="flex flex-col gap-2 border-b border-swu-border/20 pb-3 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      {renamingBuildplanId === plan.id ? (
                        renderRenameForm(plan.id)
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-swu-primary truncate">
                            {plan.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              startRenameBuildplan(plan.id, plan.name)
                            }
                            aria-label={t('Bauplan {{name}} umbenennen', { name: plan.name })}
                            className="px-1.5 py-0.5 rounded border border-swu-border text-[10px] text-swu-muted"
                          >
                            {t('Name ändern')}
                          </button>
                        </div>
                      )}
                      <div className="text-[10px] text-swu-muted">
                        {t('{{name}} · {{shipCount}} Schiffe', { name: shipClass?.name ?? t('Klasse #{{shipClassId}}', { shipClassId: plan.shipClassId }), shipCount: plan.shipCount ?? 0 })}
                        {plan.buildSeconds != null &&
                          ` ${t('· Bauzeit {{buildSeconds}}', { buildSeconds: formatBuildTime(plan.buildSeconds) })}`}
                        {plan.crewRequired != null &&
                          ` ${t('· Crew {{crewRequired}}', { crewRequired: plan.crewRequired })}`}
                      </div>
                      {(stock.rawCosts.length > 0 || stock.epsCost > 0) && (
                        <div className="text-[10px] text-swu-muted">
                          {t('Basiskosten:')}{' '}
                          {stock.rawCosts.map((cost, costIndex) => (
                            <span key={cost.commodityId} className={stockClass(cost.have >= cost.amount)}>
                              {costIndex > 0 && ' · '}
                              {`${cost.amount} ${commodityMap[cost.commodityId]?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })}`}
                            </span>
                          ))}
                          {stock.epsCost > 0 && (
                            <span className={stockClass(stock.energyOk)}>
                              {stock.rawCosts.length > 0 && ' · '}
                              {t('{{epsCost}} Energie', { epsCost: stock.epsCost })}
                            </span>
                          )}
                        </div>
                      )}
                      {(plan.moduleSelections ?? []).length > 0 && (
                        <ul className="mt-1 grid gap-x-4 gap-y-0.5 text-[10px] text-swu-muted/80 sm:grid-cols-2 xl:grid-cols-3">
                          {(plan.moduleSelections ?? []).map(
                            (selection, index) => (
                              <li
                                key={selection.slotId}
                                title={t('{{slotId}} · Lager {{value}}', { slotId: selection.slotId, value: buildModuleInventoryMap(availableModules)[selection.commodityId] ?? 0 })}
                                className={`truncate ${stockClass(
                                  (buildModuleInventoryMap(availableModules)[selection.commodityId] ?? 0) >=
                                    (stock.need[selection.commodityId] ?? 1),
                                )}`}
                              >
                                {plan.moduleNames?.[index] ??
                                  t('Modul #{{commodityId}}', { commodityId: selection.commodityId })}
                              </li>
                            ),
                          )}
                        </ul>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={buildplanShipNames[plan.id] ?? ''}
                      onChange={(event) =>
                        setBuildplanShipNames((current) => ({
                          ...current,
                          [plan.id]: event.target.value,
                        }))
                      }
                      placeholder={t('Schiffsname')}
                      className="w-40 px-2 py-1 bg-swu-bg border border-swu-border rounded text-[10px] text-swu-primary"
                    />
                    <button
                      onClick={() => startBuildFromPlan(plan.id)}
                      className="px-2 py-1 rounded bg-swu-primary/10 border border-swu-border text-[10px] text-swu-primary"
                    >
                      {t('Bearbeiten & Bauen')}
                    </button>
                    <Tooltip
                      content={
                        plan.canDelete
                          ? t('Bauplan löschen')
                          : t('Der Bauplan wird von einem Auftrag oder Schiff verwendet.')
                      }
                    >
                      <span tabIndex={plan.canDelete ? -1 : 0}>
                        <button
                          type="button"
                          onClick={() =>
                            runShipyardAction(`delete-plan-${plan.id}`, () =>
                              onDeleteBuildplan(plan.id),
                            )
                          }
                          disabled={
                            !plan.canDelete ||
                            busyShipyardAction === `delete-plan-${plan.id}`
                          }
                          aria-label={t('Bauplan {{name}} löschen', { name: plan.name })}
                          className="px-2 py-1 rounded border border-swu-danger/50 text-[10px] text-swu-danger disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {t('Löschen')}
                        </button>
                      </span>
                    </Tooltip>
                    <button
                      onClick={() =>
                        runShipyardAction(`use-plan-${plan.id}`, () =>
                          onBuildFromBuildplan(
                            plan.id,
                            buildplanShipName(plan.id, defaultShipName),
                            selectedShipyardFunctionId ?? undefined,
                          ),
                        )
                      }
                      disabled={busyShipyardAction === `use-plan-${plan.id}` || !stock.canBuild}
                      title={stock.canBuild ? undefined : missingReasons.join(', ')}
                      className="px-2 py-1 rounded bg-swu-accent/20 border border-swu-accent text-[10px] text-swu-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {t('Sofort bauen')}
                    </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {designableClasses
              .map((shipClass) => (
                <button
                  key={shipClass.id}
                  onClick={() => {
                    setSelectedClass(shipClass);
                    setShipName(shipClass.name);
                    setBuildPlanName(t('{{name}} Bauplan', { name: shipClass.name }));
                    setEditingPlanId(null);
                    setModuleSelections([]);
                    setView('moduleDesign');
                  }}
                  className="rounded border border-swu-border bg-swu-surface px-3 py-3 text-left hover:border-swu-accent/50"
                >
                  <img
                    src={shipClassPortrait(shipClass.key)}
                    alt={shipClass.name}
                    className="mb-1 h-12 object-contain"
                  />
                  <div className="font-semibold text-swu-primary">
                    {shipClass.name}
                  </div>
                  <div className="text-[10px] text-swu-muted">
                    {t('Typ: {{category}} · Hülle {{hullBase}} · Schilde {{shieldBase}}', { category: hullCategoryLabel(shipClass.category), hullBase: shipClass.hullBase, shieldBase: shipClass.shieldBase })}
                  </div>
                  <div className="mt-2 text-[10px] text-swu-muted">
                    {t('Crew {{crewMin}}/{{availableCrew}} · Laderaum {{cargoCapacity}}', { crewMin: shipClass.crewMin, availableCrew, cargoCapacity: shipClass.cargoCapacity })}
                  </div>
                  <div className="mt-1 text-[10px] text-swu-muted">
                    {t('Im Einsatz: {{inUseCount}} · Baupläne: {{buildplanCount}}', { inUseCount: shipLayouts.find(
                      (layout) => layout.shipClassId === shipClass.id,
                    )?.inUseCount ?? 0, buildplanCount: shipLayouts.find(
                      (layout) => layout.shipClassId === shipClass.id,
                    )?.buildplanCount ?? 0 })}
                  </div>
                  {isResourceOnlyFixedRump && (
                    <div className="mt-1 text-[10px] text-swu-accent">
                      {t('Nur Ressourcen: keine Module auswählbar.')}
                    </div>
                  )}
                </button>
              ))}
          </div>
        </div>
      )}

      {view === 'moduleDesign' && selectedClass && selectedLayout && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 rounded border border-swu-border bg-swu-surface px-3 py-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-sm font-semibold text-swu-primary">
                {designerMode === 'retrofit'
                  ? t('Umrüstungs-Designer')
                  : isResourceOnlyFixedRump
                    ? t('Rumpf-Bau')
                    : t('Modul-Designer')}{' '}
                · {selectedClass.name}
              </div>
              <div className="text-[10px] text-swu-muted">
                {selectedLayout
                  ? summarizeSelections(
                      selectedLayout.slots,
                      designerModuleSelections,
                    )
                  : t('Keine Slotdaten verfügbar')}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() =>
                  setView(
                    designerMode === 'build'
                      ? 'buildSelection'
                      : 'retrofitSelection',
                  )
                }
                className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
              >
                {t('Zurück')}
              </button>
              <button
                onClick={resetDesigner}
                className="rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
              >
                {t('Abbrechen')}
              </button>
            </div>
          </div>

          {/* Build action bar */}
          <div className="rounded border border-swu-border bg-swu-surface px-3 py-2 text-xs">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[8rem]">
                <div className="text-[10px] font-bold uppercase text-swu-muted">
                  {t('Schiffsname')}
                </div>
                <input
                  type="text"
                  value={shipName}
                  onChange={(event) => setShipName(event.target.value)}
                  className="mt-0.5 w-full rounded border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary"
                />
              </div>
              <div className="flex-1 min-w-[8rem]">
                <div className="text-[10px] font-bold uppercase text-swu-muted">
                  {t('Bauplanname')}
                </div>
                {editingPlanId != null &&
                renamingBuildplanId === editingPlanId ? (
                  <div className="mt-0.5">
                    {renderRenameForm(editingPlanId)}
                  </div>
                ) : (
                  <div className="mt-0.5 flex items-center gap-2">
                    <input
                      type="text"
                      value={buildPlanName}
                      onChange={(event) => setBuildPlanName(event.target.value)}
                      className="w-full rounded border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary"
                    />
                    {editingPlanId != null && (
                      <button
                        type="button"
                        onClick={() =>
                          startRenameBuildplan(
                            editingPlanId,
                            buildplans.find((p) => p.id === editingPlanId)
                              ?.name ?? buildPlanName,
                          )
                        }
                        className="whitespace-nowrap rounded border border-swu-border px-2 py-1 text-[10px] text-swu-muted"
                      >
                        {t('Name ändern')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="text-[10px] text-swu-muted whitespace-nowrap">
                {t('Crew {{availableCrew}}/{{crewMin}}', { availableCrew, crewMin: selectedClass.crewMin ?? 0 })}
              </div>
              <div
                className={`text-[10px] whitespace-nowrap ${
                  availableEnergy != null && availableEnergy < designerEpsCost
                    ? 'text-red-400'
                    : 'text-swu-muted'
                }`}
              >
                {t('Energiekosten {{designerEpsCost}}{{value}}', { designerEpsCost, value: availableEnergy != null
                  ? ` ${t('(vorhanden {{availableEnergy}})', { availableEnergy })}`
                  : '' })}
              </div>
              {(selectedLayout?.baseModuleCount ?? 1) > 1 && (
                <div className="text-[10px] text-swu-muted">
                  {t('Basismodule werden')}{' '}{selectedLayout?.baseModuleCount}{t('× benötigt (jeweils dasselbe Modul), Spezialmodule 1×')}
                </div>
              )}
              {occupyingJob && (
                <div className="text-[10px] text-yellow-300 whitespace-nowrap">
                  {t('Werft belegt')}
                </div>
              )}
              {!isResourceOnlyFixedRump && (
                <button
                  onClick={handleCreateBuildplan}
                  disabled={
                    !buildPlanName.trim() ||
                    designerOverloaded ||
                    busyShipyardAction === 'create-buildplan'
                  }
                  className="rounded border border-swu-primary/40 bg-swu-primary/10 px-3 py-1.5 text-xs font-semibold text-swu-primary disabled:opacity-40"
                >
                  {t('Plan speichern')}
                </button>
              )}
              {designerMode === 'build' ? (
                <button
                  onClick={handleBuild}
                  disabled={!shipName.trim() || designerOverloaded || building}
                  className="rounded border border-swu-accent bg-swu-accent/15 px-3 py-1.5 text-xs font-semibold text-swu-accent disabled:opacity-40"
                >
                  {building ? t('Baut…') : t('Schiff bauen')}
                </button>
              ) : (
                <button
                  onClick={handleRetrofit}
                  disabled={designerOverloaded || busyShipyardAction === `retrofit-${retrofitShipId}`}
                  className="rounded border border-swu-accent bg-swu-accent/15 px-3 py-1.5 text-xs font-semibold text-swu-accent disabled:opacity-40"
                >
                  {t('Umrüstung starten')}
                </button>
              )}
            </div>
            {designerMode === 'retrofit' && selectedShip && (
              <div className="mt-2 text-[10px] text-swu-muted">
                {t('Retrofit für')}{' '}
                <span className="text-swu-primary">
                  <ShipName name={selectedShip.name} />
                </span>
              </div>
            )}
            {isFixedLayout && !isResourceOnlyFixedRump && (
              <div className="mt-2 rounded border border-swu-accent/40 bg-swu-accent/10 px-2 py-2 text-[10px] text-swu-accent">
                {t('Fester Rumpf: Kosten und Module sind durch die Hangar/Jägerwerft-Definition vorgegeben.')}
              </div>
            )}
            {isResourceOnlyFixedRump && (
              <div className="mt-2 rounded border border-swu-accent/40 bg-swu-accent/10 px-2 py-2 text-[10px] text-swu-accent">
                {t('Reiner Ressourcenrumpf: gemäß STU benötigen erste Frachtschiffe, Arbeitsdroiden und erste unbemannte Kolonieschiffe nur Ressourcen und keine Module.')}
              </div>
            )}
            {designerMode === 'retrofit' && selectedShip && selectedLayout && (
              <div className="mt-2 rounded border border-swu-border/40 bg-swu-bg/40 px-2 py-2 text-[10px] text-swu-muted space-y-1">
                <div className="font-semibold text-swu-primary">
                  {t('Umrüstungs-Delta')}
                </div>
                {selectedLayout.slots.map((slot) => {
                  const previousCommodityId = selectedShip.modules.find(
                    (module) => module.slotId === slot.slotId,
                  )?.commodityId;
                  const nextCommodityId = designerModuleSelections.find(
                    (selection) => selection.slotId === slot.slotId,
                  )?.commodityId;
                  return (
                    <div
                      key={slot.slotId}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>{slot.label}</span>
                      <span className="text-right">
                        {retrofitChangeLabel(
                          previousCommodityId ?? undefined,
                          nextCommodityId ?? undefined,
                        )}
                        {' · '}
                        {nextCommodityId != null
                          ? moduleNameByCommodity(
                              availableModules,
                              nextCommodityId,
                            )
                          : previousCommodityId != null
                            ? moduleNameByCommodity(
                                availableModules,
                                previousCommodityId,
                              )
                            : t('Leer')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {error && <p className="mt-1 text-[10px] text-red-400">{error}</p>}
          </div>

          {isResourceOnlyFixedRump ? (
            <div className="rounded border border-swu-border bg-swu-surface px-3 py-3 text-xs space-y-2">
              <div className="text-sm font-semibold text-swu-primary">
                {t('Reiner Ressourcenrumpf')}
              </div>
              <div className="text-[10px] text-swu-muted">
                {t('Dieser Rumpf entspricht der STU-Regel für erste Frachtschiffe, Arbeitsdroiden oder erste unbemannte Kolonieschiffe: Bau nur über Ressourcen, ohne frei wählbare Module.')}
              </div>
              <div className="text-[10px] text-swu-muted">
                {t('Benötigte Ressourcen: {{value}}', { value: (selectedLayout.fixedBuildCosts ?? [])
                  .map(
                    (cost) =>
                      `${cost.amount} ${commodityMap[cost.commodityId]?.name ?? `#${cost.commodityId}`}`,
                  )
                  .join(', ') || t('keine') })}
              </div>
            </div>
          ) : (
            <>
              {(() => {
                const moduleCommodityIds = new Set(
                  availableModules.map((module) => module.commodityId),
                );
                const rawCosts = (selectedLayout.hullBuildCosts ?? []).filter(
                  (cost) => !moduleCommodityIds.has(cost.commodityId),
                );
                if (rawCosts.length === 0) return null;
                return (
                  <div className="rounded border border-swu-border bg-swu-surface px-3 py-2 text-[10px] text-swu-muted">
                    {t('Basisrohstoffe zusätzlich zu den Modulen: {{value}}', { value: rawCosts
                      .map(
                        (cost) =>
                          `${cost.amount} ${commodityMap[cost.commodityId]?.name ?? t('Ware #{{commodityId}}', { commodityId: cost.commodityId })}`,
                      )
                      .join(', ') })}
                  </div>
                );
              })()}
            <ShipHullDesigner
              layout={selectedLayout}
              shipClassKey={selectedClass.key}
              availableModules={availableModules}
              moduleSelections={designerModuleSelections}
              maxCrew={selectedClass.crewMax ?? 0}
              onChange={isFixedLayout ? () => undefined : setModuleSelections}
            />
            </>
          )}
        </div>
      )}
    </div>
  );
}
