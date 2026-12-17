import type { BuildingDef, BuildingFunctionDef, GameDataService } from '../game-data/game-data.service';
import {
  applyProductionBoost,
  isProductionBoostedBuilding,
  PRODUCTION_BOOST_COMMODITY_IDS,
  resolveBuildingEpsProc,
  type ProductionBoostState,
} from '@swuniverse/shared';
import { applyBugHunterBoost, BUG_HUNTER_COMMODITY_IDS } from '../awards/bug-hunter-award';
import type { ColonyFieldYieldDto } from '@swuniverse/shared';
import { CelestialObjectType } from '../starmap/entities/celestial-object.entity';
import {
  findArchetypeBySwuClassId,
  getSwuUndergroundMixin,
  getSwuZoneLetter,
} from '../starmap/generator/swu-archetype-registry';
import { resolveSwuInstance, type SwuZoneSlot } from '../starmap/generator/swu-planet-archetypes.generator';
import { energyYieldFactor, housingYieldFactor, productionYieldFactor } from './colony-bonus-marker.util';
import { getColonyChangeable, getEffectiveCurrentPopulation } from './colony-stats.service';
import type { ColonyField } from './entities/colony-field.entity';
import type { Colony } from './entities/colony.entity';

/**
 * Koloniebilanz (GLOSSARY.md): Produktionsrechnung einer Kolonie für einen Haupttick.
 * Rein: Katalog, Kolonie und Account-Modifier rein, Ergebnis raus. Der Tick bucht es,
 * die Anzeigen zeigen dasselbe Ergebnis.
 */
export type BalanceCatalog = GameDataService;

/**
 * Lebensstandard (Grundversorgung) aller aktiven Kolonien eines Accounts gegen ihre ganze Bevölkerung.
 * Treibt Einwanderung und Crewfaktor auf jeder Kolonie des Besitzers.
 */
export interface AccountLifeStandard {
  absolute: number;
  population: number;
  workers: number;
  percent: number;
}

/** Account-Modifier der Koloniebilanz; Pflicht, damit kein Aufrufer Boosts stillschweigend vergisst. */
export interface ColonyBalanceModifiers {
  productionBoost: ProductionBoostState | null;
  bugHunterBoosts: number;
  lifeStandard: AccountLifeStandard;
}

export const NO_LIFE_STANDARD: AccountLifeStandard = { absolute: 0, population: 0, workers: 0, percent: 0 };

export const NO_BALANCE_MODIFIERS: ColonyBalanceModifiers = {
  productionBoost: null,
  bugHunterBoosts: 0,
  lifeStandard: NO_LIFE_STANDARD,
};

/** STU `ColonyPopulationCalculator::getLifeStandardPercentage`; Bevölkerung = Arbeiter + Arbeitslose. */
export function lifeStandardPercent(population: number, absolute: number): number {
  if (absolute <= 0) return 0;
  if (absolute >= population) return 100;
  return Math.floor((absolute * 100) / population);
}

/**
 * Lebensstandard der Kolonien eines Accounts (Stand vor dem Tick). Aufgegebene Kolonien zählen nicht.
 * Grundversorgung ist eine Effektware und wird nicht geboostet, daher reicht die Kapazität.
 */
export function accountLifeStandard(
  catalog: BalanceCatalog,
  colonies: Colony[],
  capacityOf: (colony: Colony) => ColonyEffectsView = (colony) => calculateColonyCapacity(catalog, colony),
): AccountLifeStandard {
  const commodityId = catalog.getSocialEffects()?.lifeStandardCommodityId;
  return poolLifeStandard(
    colonies
      .filter((colony) => !colony.isAbandoned)
      .map((colony) => ({
        absolute: commodityId == null ? 0 : effectAmount(capacityOf(colony), commodityId),
        population: getEffectiveCurrentPopulation(colony),
        workers: getColonyChangeable(colony).workers ?? 0,
      })),
  );
}

/** Poolt Lebensstandard, Bevölkerung und Arbeiter der Kolonien eines Accounts. */
export function poolLifeStandard(
  entries: Array<{ absolute: number; population: number; workers: number }>,
): AccountLifeStandard {
  const sum = (pick: (entry: (typeof entries)[number]) => number) =>
    entries.reduce((total, entry) => total + Math.max(0, pick(entry)), 0);
  const absolute = sum((entry) => entry.absolute);
  const population = sum((entry) => entry.population);
  return { absolute, population, workers: sum((entry) => entry.workers), percent: lifeStandardPercent(population, absolute) };
}

export interface ColonyBalanceOptions {
  /** Felder, die nicht zählen (Abschaltung, Abriss, Ersatz). */
  excludedFieldIds?: ReadonlySet<number>;
  /** Zufall in [0, 1) für den Nachkommaanteil des Kammerjäger-Boosts; ohne: abgerundet (Anzeige). */
  roll?: () => number;
}

export interface ColonyEffectiveFunction extends BuildingFunctionDef {
  buildingIds: number[];
}

export interface ColonyEffectiveState {
  orbitalMaintenance: {
    production: number;
    consumption: number;
    balance: number;
  };
  population: {
    current: number;
    workers: number;
    available: number;
    maxHousing: number;
    freeHousing: number;
    housingBonus: number;
  };
  energy: {
    current: number;
    max: number;
    delta: number;
    production: number;
    consumption: number;
  };
  storage: {
    current: number;
    max: number;
    free: number;
    delta: number;
    bonus: number;
  };
  functions: {
    active: ColonyEffectiveFunction[];
    activeIds: number[];
  };
  production: {
    storage: Array<{ commodityId: number; amount: number }>;
    effects: Array<{ commodityId: number; amount: number }>;
    deposits: Array<{ commodityId: number; amount: number }>;
  };
  shortages: Array<{
    code: string;
    label: string;
    commodityId?: number;
    amount?: number;
  }>;
}

export interface ColonyBalance {
  activeFields: ColonyField[];
  /** Einwanderung im nächsten Tick mit dem gepoolten Lebensstandard des Accounts. */
  growth: number;
  energyDelta: number;
  productionDelta: Map<number, number>;
  depositDelta: Map<number, number>;
  depositConsumption: Map<number, number>;
  researchPoints: number;
  workersUsed: number;
  housingBonus: number;
  /** @deprecated use housingBonus for raw active-building housing contribution. */
  housing: number;
  maxHousing: number;
  freeHousing: number;
  storageBonus: number;
  effectivePopulationMax: number;
  effectiveStorageMax: number;
  effectiveState: ColonyEffectiveState;
}

/**
 * Kapazität einer Kolonie: alles aus der Koloniebilanz außer lagerbaren Waren. Hängt nicht von
 * Account-Modifiern ab, weil Boosts nur lagerbare Waren treffen (Katalog-Invariante in colony-balance.spec.ts).
 * `effectDelta`: Effektwaren wie Grundversorgung, Hoffnung, Logistik.
 */
export type ColonyCapacity = Omit<ColonyBalance, 'productionDelta' | 'effectiveState' | 'growth'> & {
  effectDelta: Map<number, number>;
  effectiveState: Omit<ColonyEffectiveState, 'production' | 'storage'> & {
    storage: Omit<ColonyEffectiveState['storage'], 'delta'>;
  };
};

/** Was Soziales, Crew und Wachstum lesen: Kapazität plus Effektwaren. Bilanz und Kapazität liefern es beide. */
export type ColonyEffectsView = Pick<
  ColonyCapacity,
  'activeFields' | 'energyDelta' | 'workersUsed' | 'maxHousing' | 'effectiveStorageMax' | 'researchPoints'
> & {
  effectiveState?: Pick<ColonyEffectiveState, 'population' | 'energy' | 'functions'> & {
    storage: Pick<ColonyEffectiveState['storage'], 'free' | 'current' | 'max'>;
  };
  effectDelta?: ReadonlyMap<number, number>;
  productionDelta?: ReadonlyMap<number, number>;
};

/** Menge einer Effektware (Grundversorgung, Hoffnung, Logistik); gleich in Bilanz und Kapazität. */
export function effectAmount(view: Pick<ColonyEffectsView, 'effectDelta' | 'productionDelta'>, commodityId: number): number {
  return (view.effectDelta ?? view.productionDelta)?.get(commodityId) ?? 0;
}

export function calculateColonyCapacity(
  catalog: BalanceCatalog,
  colony: Colony,
  excludedFieldIds?: ReadonlySet<number>,
): ColonyCapacity {
  const { productionDelta, growth: _growth, ...balance } = calculateColonyBalance(catalog, colony, NO_BALANCE_MODIFIERS, {
    excludedFieldIds,
  });
  const effectDelta = new Map(
    [...productionDelta].filter(([commodityId]) => catalog.getCommodity(commodityId)?.isSaveable !== true),
  );
  const { production: _production, storage, ...state } = balance.effectiveState;
  const { delta: _delta, ...storageWithoutDelta } = storage;
  return { ...balance, effectDelta, effectiveState: { ...state, storage: storageWithoutDelta } };
}

/** STU `COMMODITY_EFFECT_UNDERGROUND_LOGISTICS`. */
const UNDERGROUND_LOGISTICS_COMMODITY_ID = 800000239;

/** Kyber-Kristall-Vorkommen (Dilithium-Vorkommen), siehe colonization/swu-zone-ores.ts. */
const SWU_KYBER_COMMODITY_ID = 800000225;

/** Sondererze (Linien A-E), Beskar und Tibanna - alles ausser Phrik, Kyber, Hypermaterie. */
const SWU_SPECIAL_ORE_IDS = [800000227, 800000228, 800000229, 800000230, 800000231, 800000232, 800000233];

export function calculateColonyBalance(
  catalog: BalanceCatalog,
  colony: Colony,
  modifiers: ColonyBalanceModifiers,
  options: ColonyBalanceOptions = {},
): ColonyBalance {
  const excludedFieldIds = options.excludedFieldIds ?? new Set<number>();
  const activeFields = (colony.fields ?? []).filter(
    (field) =>
      field.buildingId &&
      !field.isBuilding &&
      field.isActive &&
      !excludedFieldIds.has(field.id),
  );
  const productionDelta = new Map<number, number>();
  const depositDelta = new Map<number, number>();
  const depositConsumption = new Map<number, number>();
  let energyDelta = 0;
  let energyProduction = 0;
  let energyConsumption = 0;
  let researchPoints = 0;
  let workersUsed = 0;
  let housingBonus = 0;
  let storageBonus = 0;
  let energyBonus = 0;
  const activeFunctionBuildingIds = new Map<number, Set<number>>();
  const productionBoost = modifiers.productionBoost;
  /** Unskalierte Summen der geboosteten Zeilen je Ware, getrennt nach Erzeugung und Verbrauch. */
  const boostedBase = new Map<number, { produced: number; consumed: number }>();

  for (const field of activeFields) {
    const buildingId = field.buildingId!;
    for (const functionId of catalog.getBuildingFunctions(buildingId)) {
      const buildingIds =
        activeFunctionBuildingIds.get(functionId) ?? new Set<number>();
      buildingIds.add(buildingId);
      activeFunctionBuildingIds.set(functionId, buildingIds);
    }
    const definition = catalog.getBuilding(buildingId);
    if (!definition) continue;
    const epsProc = fieldEpsProc(catalog, colony, field, definition);
    energyDelta += epsProc;
    if (epsProc > 0) energyProduction += epsProc;
    if (epsProc < 0) energyConsumption += Math.abs(epsProc);
    researchPoints += definition.researchPoints || 0;
    workersUsed += definition.bevUse || 0;
    housingBonus += (definition.bevPro || 0) * housingYieldFactor(field, catalog);
    const boostFactor =
      productionBoost && isProductionBoostedBuilding(definition.production)
        ? productionBoost.factor
        : 1;
    for (const output of definition.production) {
      const commodity = catalog.getCommodity(output.commodityId);
      const targetDelta = commodity?.isDeposit
        ? depositDelta
        : productionDelta;
      const baseAmount =
        output.amount > 0
          ? output.amount * productionYieldFactor(field, output.commodityId, catalog)
          : output.amount;
      // Start-Produktionsboost: Durchsatz der Kettengebäude, nicht Energie und nicht Vorkommen.
      // Geboostete Zeilen werden erst gesammelt und nach der Schleife einmal je Ware
      // und Richtung aufgerundet, damit ausgeglichene Ketten auch mit Boost aufgehen.
      const boostedConsumption =
        productionBoost != null &&
        definition.productionBoostConsumer === true &&
        baseAmount < 0 &&
        PRODUCTION_BOOST_COMMODITY_IDS.has(output.commodityId);
      if (!commodity?.isDeposit && (boostFactor > 1 || boostedConsumption)) {
        const totals = boostedBase.get(output.commodityId) ?? { produced: 0, consumed: 0 };
        if (baseAmount > 0) totals.produced += baseAmount;
        else totals.consumed += baseAmount;
        boostedBase.set(output.commodityId, totals);
        continue;
      }
      const amount = baseAmount;
      targetDelta.set(
        output.commodityId,
        (targetDelta.get(output.commodityId) || 0) + amount,
      );
      if (commodity?.isDeposit && output.amount < 0) {
        depositConsumption.set(
          output.commodityId,
          (depositConsumption.get(output.commodityId) || 0) +
            Math.abs(output.amount),
        );
      }
    }
  }

  if (productionBoost) {
    for (const [commodityId, totals] of boostedBase) {
      const boosted =
        applyProductionBoost(totals.produced, productionBoost.factor) +
        applyProductionBoost(totals.consumed, productionBoost.factor);
      productionDelta.set(commodityId, (productionDelta.get(commodityId) || 0) + boosted);
    }
  }

  // Kammerjäger: +5 % je aktivem Boost auf die Netto-Produktion; der Nachkommaanteil kommt mit Wahrscheinlichkeit.
  if (modifiers.bugHunterBoosts > 0) {
    const roll = options.roll ?? (() => 1);
    for (const commodityId of BUG_HUNTER_COMMODITY_IDS) {
      const amount = productionDelta.get(commodityId);
      if (amount !== undefined && amount > 0) {
        productionDelta.set(commodityId, applyBugHunterBoost(amount, modifiers.bugHunterBoosts, roll()));
      }
    }
  }

  // STU `ColonyCorrector`: capacity counts every finished building, active or not;
  // logistics consumers only while an active building produces underground logistics.
  const hasUndergroundLogistics = activeFields.some((field) =>
    catalog
      .getBuilding(field.buildingId!)
      ?.production.some((output) => output.commodityId === UNDERGROUND_LOGISTICS_COMMODITY_ID && output.amount > 0),
  );
  for (const field of colony.fields ?? []) {
    if (!field.buildingId || field.isBuilding || excludedFieldIds.has(field.id)) continue;
    const definition = catalog.getBuilding(field.buildingId);
    if (!definition) continue;
    const needsLogistics = definition.production.some(
      (output) => output.commodityId === UNDERGROUND_LOGISTICS_COMMODITY_ID && output.amount < 0,
    );
    if (needsLogistics && !hasUndergroundLogistics) continue;
    storageBonus += definition.bonuses.storage;
    energyBonus += definition.bonuses.energy || 0;
  }

  if (colony.swuZoneSlot != null && colony.celestialObject) {
    // SWU-Archetyp-Kolonie: Rohstoffe haengen am Biom-Buchstaben der
    // gewaehlten Zone, nicht an einer festen classId (siehe
    // getSwuBaseProduction - "mehr ueber die Biome, weniger ueber die
    // Archetypen", Balancing-Konversation).
    for (const entry of swuBaseProduction(catalog, colony)) {
      depositDelta.set(
        entry.commodityId,
        (depositDelta.get(entry.commodityId) || 0) + entry.amount,
      );
    }
  } else {
    const colonyClass = catalog.getColonyClass(colony.colonyClassId);
    if (colonyClass) {
      for (const baseProduction of colonyClass.baseProduction) {
        depositDelta.set(
          baseProduction.commodityId,
          (depositDelta.get(baseProduction.commodityId) || 0) +
            baseProduction.amount,
        );
      }
    }
  }

  const changeable = getColonyChangeable(colony);
  const effectiveCurrentPopulation = getEffectiveCurrentPopulation(colony);
  const persistedOrComputedMaxHousing = changeable.maxPopulation ?? 0;
  const maxHousing = Math.max(
    persistedOrComputedMaxHousing,
    effectiveCurrentPopulation,
  );
  const freeHousing = Math.max(0, maxHousing - effectiveCurrentPopulation);

  const effectiveEnergyMax = (changeable.maxEnergy ?? colony.energyMax) + energyBonus;
  const effectiveStorageMax =
    (changeable.maxStorage ?? colony.storageMax) + storageBonus;
  const storageCurrent = colony.storageUsed ?? 0;
  const storageProduction: Array<{ commodityId: number; amount: number }> =
    [];
  const effectProduction: Array<{ commodityId: number; amount: number }> = [];
  for (const [commodityId, amount] of productionDelta) {
    const commodity = catalog.getCommodity(commodityId);
    if (commodity?.isSaveable) {
      storageProduction.push({ commodityId, amount });
    } else {
      effectProduction.push({ commodityId, amount });
    }
  }
  const depositProduction = Array.from(depositDelta.entries()).map(
    ([commodityId, amount]) => ({ commodityId, amount }),
  );
  const orbitalMaintenanceAmount = productionDelta.get(800000256) ?? 0;
  const orbitalMaintenance = {
    production: Math.max(0, orbitalMaintenanceAmount),
    consumption: Math.abs(Math.min(0, orbitalMaintenanceAmount)),
    balance: orbitalMaintenanceAmount,
  };
  const activeFunctions = Array.from(activeFunctionBuildingIds.entries())
    .map(([functionId, buildingIds]) => {
      const definition = catalog.getBuildingFunction(functionId);
      return {
        id: functionId,
        key: definition?.key ?? String(functionId),
        name: definition?.name ?? `Function ${functionId}`,
        buildingIds: Array.from(buildingIds).sort((a, b) => a - b),
      };
    })
    .sort((a, b) => a.id - b.id);

  const effectiveState: ColonyEffectiveState = {
    orbitalMaintenance,
    population: {
      current: effectiveCurrentPopulation,
      workers: changeable.workers ?? workersUsed,
      available:
        changeable.workless ??
        Math.max(0, effectiveCurrentPopulation - workersUsed),
      maxHousing,
      freeHousing,
      housingBonus,
    },
    energy: {
      current: changeable.energy ?? colony.energy ?? 0,
      max: effectiveEnergyMax,
      delta: energyDelta,
      production: energyProduction,
      consumption: energyConsumption,
    },
    storage: {
      current: storageCurrent,
      max: effectiveStorageMax,
      free: Math.max(0, effectiveStorageMax - storageCurrent),
      delta: Array.from(productionDelta.values()).reduce(
        (sum, value) => sum + value,
        0,
      ),
      bonus: storageBonus,
    },
    functions: {
      active: activeFunctions,
      activeIds: activeFunctions.map((fn) => fn.id),
    },
    production: {
      storage: storageProduction,
      effects: effectProduction,
      deposits: depositProduction,
    },
    shortages: [],
  };

  return {
    activeFields,
    growth: colonyGrowth(catalog, colony, modifiers.lifeStandard.percent),
    energyDelta,
    productionDelta,
    depositDelta,
    depositConsumption,
    researchPoints,
    workersUsed,
    housingBonus,
    housing: housingBonus,
    maxHousing,
    freeHousing,
    storageBonus,
    effectivePopulationMax: maxHousing,
    effectiveStorageMax,
    effectiveState,
  };
}

export interface ColonyTickInputs {
  /** Lagerstand je Ware. */
  storage: ReadonlyMap<number, number>;
  /** Vorkommen-Rest je Ware; fehlende Ware = kein Vorkommen (Mangel). */
  depositsLeft: ReadonlyMap<number, number>;
  /** Tick: Math.random; Anzeige: weglassen (Kammerjäger-Nachkomma abgerundet). */
  roll?: () => number;
}

export interface ColonyTickDeactivation {
  fieldId: number;
  fieldIndex: number;
  buildingId: number;
  buildingName: string;
  reason: string;
  commodityId?: number;
}

export interface ColonyTickSimulation {
  deactivations: ColonyTickDeactivation[];
  /** Bilanz nach den Abschaltungen, mit `roll`. */
  balance: ColonyBalance;
  /** Gebuchte Lagerdeltas: erst Abzüge, dann Zugänge in STU-Buchungsreihenfolge. */
  booked: Map<number, number>;
  /** Erste Ware, die nicht mehr (vollständig) ins Lager passt. */
  storageFull?: number;
  storageUsed: number;
  energy: number;
  depositsLeft: Map<number, number>;
}

/**
 * Ein Haupttick der Kolonie ohne Datenbank: Mangel-Abschaltung, dann Buchung bis zur Lagergrenze.
 * Ändert `colony` nicht. Abgeschaltete Gebäude bleiben inaktiv in der Kolonie und behalten
 * ihren Lagerbonus (STU `BuildingActivationHandler::deactivate`).
 */
export function simulateColonyTick(
  catalog: BalanceCatalog,
  colony: Colony,
  modifiers: ColonyBalanceModifiers,
  inputs: ColonyTickInputs,
): ColonyTickSimulation {
  const changeable = { ...getColonyChangeable(colony) };
  const sim = { ...colony, fields: (colony.fields ?? []).map((field) => ({ ...field })), changeable } as Colony;
  const deactivations: ColonyTickDeactivation[] = [];
  const balanceOf = () => calculateColonyBalance(catalog, sim, modifiers);

  const deactivateFirst = (
    activeFields: ColonyField[],
    reason: string,
    matches: (definition: BuildingDef) => boolean,
    commodityId?: number,
  ): boolean => {
    // STU's selection query has no ordering; field index keeps SWU deterministic.
    for (const field of [...activeFields].sort((a, b) => a.fieldIndex - b.fieldIndex || a.id - b.id)) {
      const definition = catalog.getBuilding(field.buildingId!);
      if (!definition || !matches(definition)) continue;
      // Wie BuildingLifecycleService.deactivateBuildingStats.
      const workers = Math.min(changeable.workers, definition.bevUse || 0);
      changeable.workers -= workers;
      changeable.workless += workers;
      changeable.maxPopulation = Math.max(
        0,
        (changeable.maxPopulation ?? 0) - (definition.bevPro || 0) * housingYieldFactor(field, catalog),
      );
      field.isActive = false;
      deactivations.push({
        fieldId: field.id,
        fieldIndex: field.fieldIndex,
        buildingId: field.buildingId!,
        buildingName: definition.name,
        reason,
        ...(commodityId !== undefined ? { commodityId } : {}),
      });
      return true;
    }
    return false;
  };

  while (true) {
    let deactivated = false;
    let current = balanceOf();
    const commodityIds = [
      ...new Set([...current.productionDelta.keys(), ...current.depositConsumption.keys()]),
    ].sort((a, b) => a - b);

    // STU checks every commodity before housing and energy, removing at most one consumer
    // per commodity in each round; a building can consume several commodities, so recalc.
    for (const commodityId of commodityIds) {
      const commodity = catalog.getCommodity(commodityId);
      const depositDelta = current.depositDelta.get(commodityId) ?? 0;
      let shortage = false;
      if (current.depositConsumption.has(commodityId) && depositDelta < 0) {
        const left = inputs.depositsLeft.get(commodityId);
        shortage = left === undefined || left < Math.abs(depositDelta);
      }
      const amount = current.productionDelta.get(commodityId) ?? 0;
      if (amount < 0 && !(commodity?.isTradeOnly && !commodity.isEffect)) {
        shortage ||= (inputs.storage.get(commodityId) ?? 0) + amount < 0;
      }
      if (!shortage) continue;
      const changed = deactivateFirst(
        current.activeFields,
        `kein ${commodity?.name ?? 'Rohstoff'}`,
        (definition) => definition.production.some((entry) => entry.commodityId === commodityId && entry.amount < 0),
        commodityId,
      );
      if (changed) {
        deactivated = true;
        current = balanceOf();
      }
    }

    // Persisted housing capacity; balance.maxHousing also includes population and masks lost housing.
    if (current.workersUsed > changeable.maxPopulation) {
      if (deactivateFirst(current.activeFields, 'Wohnraum', (definition) => (definition.bevUse || 0) > 0)) {
        deactivated = true;
        current = balanceOf();
      }
    }

    if (current.energyDelta < 0 && changeable.energy + current.energyDelta < 0) {
      if (deactivateFirst(current.activeFields, 'Energie', (definition) => (definition.epsProc || 0) < 0)) deactivated = true;
    }
    // Each pass removes an active building, so this terminates.
    if (!deactivated) break;
  }

  const balance = calculateColonyBalance(catalog, sim, modifiers, { roll: inputs.roll });

  const depositsLeft = new Map(inputs.depositsLeft);
  for (const commodityId of balance.depositConsumption.keys()) {
    const netDelta = balance.depositDelta.get(commodityId) ?? 0;
    const left = depositsLeft.get(commodityId);
    if (netDelta < 0 && left !== undefined) depositsLeft.set(commodityId, Math.max(0, left + netDelta));
  }

  const energy =
    balance.energyDelta !== 0
      ? Math.max(0, Math.min(changeable.energy + balance.energyDelta, balance.effectiveState.energy.max))
      : changeable.energy;

  const booked = new Map<number, number>();
  let storageUsed = [...inputs.storage.values()].reduce((sum, amount) => sum + amount, 0);
  let storageFull: number | undefined;
  const saveable = [...balance.productionDelta].filter(([id]) => catalog.getCommodity(id)?.isSaveable);
  for (const [commodityId, amount] of saveable) {
    if (amount >= 0 || (inputs.storage.get(commodityId) ?? 0) < -amount) continue;
    booked.set(commodityId, amount);
    storageUsed += amount;
  }
  // STU `ProceedStorage`: book in commodity sort order; the first commodity
  // that no longer fits is filled up to the limit, later ones are lost.
  const sortOf = (id: number) => catalog.getCommodity(id)?.sort ?? Number.MAX_SAFE_INTEGER;
  for (const [commodityId, amount] of saveable.sort(([a], [b]) => sortOf(a) - sortOf(b) || a - b)) {
    if (amount <= 0) continue;
    const stored = Math.max(0, Math.min(amount, balance.effectiveStorageMax - storageUsed));
    if (stored > 0) booked.set(commodityId, stored);
    storageUsed += stored;
    if (stored < amount) {
      storageFull = commodityId;
      break;
    }
  }

  return { deactivations, balance, booked, storageFull, storageUsed, energy, depositsLeft };
}

/**
 * STU `ColonyPopulationCalculator::getGrowth`: Wohnraum ist die Kapazität aktiver Gebäude (`getMaxBev`),
 * nicht max(Wohnraum, Bevölkerung). Kein Fraktionsfaktor.
 */
function colonyGrowth(catalog: BalanceCatalog, colony: Colony, percent: number): number {
  const changeable = getColonyChangeable(colony);
  if (changeable.immigrationEnabled === false) return 0;
  const population = getEffectiveCurrentPopulation(colony);
  const housing = changeable.maxPopulation ?? 0;
  if (housing - population <= 0 || percent <= 0) return 0;
  const rate = catalog.getColonyClass(colony.colonyClassId)?.bevGrowthRate ?? 100;
  let immigration = Math.ceil(((housing - population) / 3 / 100) * rate * (Math.min(100, percent) / 50));
  immigration = Math.min(immigration, housing - population);
  const populationLimit = changeable.populationLimit ?? 0;
  if (populationLimit > 0 && population + immigration > populationLimit) {
    immigration = populationLimit - population;
  }
  return Math.max(0, immigration);
}

/**
 * Ertrag eines Gebäudes auf einem Feld, wie ihn die Koloniebilanz rechnet: Solar und Marker in Energie,
 * Marker in Wohnraum und Produktion, dann Start-Boost und Kammerjäger je Zeile. Die Boosts rechnet die
 * Bilanz je Ware und Kolonie; die Summe der Feldanteile kann deshalb um ±1 abweichen (Entscheidung 2026-12-17).
 */
export function calculateFieldYield(
  catalog: BalanceCatalog,
  colony: Pick<Colony, 'solarOutputTJ'>,
  field: Pick<ColonyField, 'bonusMarker' | 'terrainTileId'>,
  buildingId: number,
  modifiers: Pick<ColonyBalanceModifiers, 'productionBoost' | 'bugHunterBoosts'>,
): ColonyFieldYieldDto | null {
  const definition = catalog.getBuilding(buildingId);
  if (!definition) return null;
  const energyBase = resolveBuildingEpsProc(definition.id, definition.epsProc, colony.solarOutputTJ);
  const housingBase = definition.bevPro || 0;
  const boost = modifiers.productionBoost;
  const boostedBuilding = boost != null && isProductionBoostedBuilding(definition.production);
  return {
    energy: { base: energyBase, marker: fieldEpsProc(catalog, colony, field, definition) - energyBase },
    housing: { base: housingBase, marker: housingBase * housingYieldFactor(field, catalog) - housingBase },
    production: definition.production.map((output) => {
      const deposit = catalog.getCommodity(output.commodityId)?.isDeposit === true;
      const withMarker =
        output.amount > 0 ? output.amount * productionYieldFactor(field, output.commodityId, catalog) : output.amount;
      const boosted =
        boost != null &&
        !deposit &&
        (boostedBuilding ||
          (output.amount < 0 &&
            definition.productionBoostConsumer === true &&
            PRODUCTION_BOOST_COMMODITY_IDS.has(output.commodityId)))
          ? applyProductionBoost(withMarker, boost.factor)
          : withMarker;
      const bugHunter =
        withMarker > 0 && modifiers.bugHunterBoosts > 0 && BUG_HUNTER_COMMODITY_IDS.includes(output.commodityId)
          ? applyBugHunterBoost(boosted, modifiers.bugHunterBoosts, 1) - boosted
          : 0;
      return {
        commodityId: output.commodityId,
        base: output.amount,
        marker: withMarker - output.amount,
        boost: boosted - withMarker,
        bugHunter,
      };
    }),
  };
}

/**
 * Rohstoff-Produktion einer SWU-Archetyp-Kolonie: haengt am Biom-Buchstaben
 * der GEWAEHLTEN ZONE (colony.swuZoneSlot), nicht an einer festen classId
 * (siehe swu-letter-resources.yaml). Bei Gasplanet kommt zusaetzlich ein
 * Bruchteil des vulkanischen Untergrund-Profils dazu (undergroundMixin).
 */
export function swuBaseProduction(
  catalog: BalanceCatalog,
  colony: Colony,
): Array<{ commodityId: number; amount: number }> {
  const celestialObject = colony.celestialObject;
  if (!celestialObject?.classId) return [];
  const archetype = findArchetypeBySwuClassId(celestialObject.classId);
  if (!archetype) return [];

  const instance = resolveSwuInstance(celestialObject);
  const isMoon = celestialObject.objectType === CelestialObjectType.MOON;

  const amounts = new Map<number, number>();
  const addLetter = (letter: string | null, factor = 1) => {
    if (!letter) return;
    for (const entry of catalog.getSwuLetterResources(letter)) {
      const amount = (isMoon ? entry.moon : entry.planet) * factor;
      if (amount === 0) continue;
      amounts.set(
        entry.commodityId,
        (amounts.get(entry.commodityId) ?? 0) + Math.round(amount),
      );
    }
  };

  addLetter(
    getSwuZoneLetter(
      archetype,
      colony.swuZoneSlot as SwuZoneSlot,
      instance.rotation,
      instance.bodyFeature,
    ),
  );
  const mixin = getSwuUndergroundMixin(archetype);
  if (mixin) addLetter(mixin.letter, mixin.factor);

  // Kyber-Marker: je Marker eine zusaetzliche Kyber-Quelle (+1) ueber die
  // Zonen-Basis hinaus (siehe swu-bonus-markers.ts).
  const kyberMarkers = (colony.fields ?? []).filter(
    (field) => field.bonusMarker === 'KYBER',
  ).length;
  if (kyberMarkers > 0) {
    amounts.set(
      SWU_KYBER_COMMODITY_ID,
      (amounts.get(SWU_KYBER_COMMODITY_ID) ?? 0) + kyberMarkers,
    );
  }

  // Onboarding-Kolonie: keine Sondererze (Primaer- wie Sekundaerquelle), siehe Colony.isStarter.
  if (colony.isStarter) {
    for (const id of SWU_SPECIAL_ORE_IDS) amounts.delete(id);
  }

  return Array.from(amounts.entries()).map(([commodityId, amount]) => ({
    commodityId,
    amount,
  }));
}

/**
 * epsProc fuer ein Gebaeude: Solar-Gebaeude (siehe
 * SWU_SOLAR_BUILDING_ENERGY_FACTOR) skalieren mit dem tatsaechlichen
 * Solarertrag der Kolonie (colony.solarOutputTJ) statt der festen
 * Katalog-epsProc zu nutzen - nur wenn die Kolonie einen gespeicherten
 * Solarertrag hat (SWU-Archetyp-Kolonie, nach dieser Aenderung gegruendet).
 * Sonst (STU-Kolonie, aeltere SWU-Kolonie ohne gespeicherten Wert, oder ein
 * anderes Gebaeude) bleibt es bei der Katalog-epsProc.
 */
/** Energie eines Gebaeudes auf diesem Feld: Solarertrag der Kolonie und Bonus-Marker eingerechnet. */
export function fieldEpsProc(
  catalog: BalanceCatalog,
  colony: Pick<Colony, 'solarOutputTJ'>,
  field: Pick<ColonyField, 'bonusMarker' | 'terrainTileId'>,
  definition: BuildingDef,
): number {
  const baseEpsProc = resolveBuildingEpsProc(definition.id, definition.epsProc, colony.solarOutputTJ);
  return baseEpsProc > 0
    ? baseEpsProc * energyYieldFactor(field, catalog)
    : baseEpsProc;
}
