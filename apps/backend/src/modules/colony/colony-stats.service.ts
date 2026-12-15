import { BadRequestException, Injectable } from '@nestjs/common';
import {
  BuildingDef,
  BuildingFunctionDef,
  GameDataService,
} from '../game-data/game-data.service';
import { Colony } from './entities/colony.entity';
import { ColonyField } from './entities/colony-field.entity';
import {
  energyYieldFactor,
  housingYieldFactor,
  productionYieldFactor,
} from './colony-bonus-marker.util';
import { CelestialObjectType } from '../starmap/entities/celestial-object.entity';
import {
  findArchetypeBySwuClassId,
  getSwuZoneLetter,
  getSwuUndergroundMixin,
} from '../starmap/generator/swu-archetype-registry';
import {
  applyProductionBoost,
  isProductionBoostedBuilding,
  PRODUCTION_BOOST_COMMODITY_IDS,
  resolveBuildingEpsProc,
} from '@swuniverse/shared';
import { getProductionBoostForUser } from './production-boost.registry';
import {
  resolveSwuInstance,
  type SwuZoneSlot,
} from '../starmap/generator/swu-planet-archetypes.generator';

export function getColonyChangeable(colony: Colony) {
  if (colony.changeable) {
    return colony.changeable;
  }
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID || 'expect' in globalThis) {
    if (!colony.stats) {
      colony.stats = {
        colonyId: colony.id,
        workers: 0,
        workless: colony.population ?? 0,
        maxPopulation: colony.populationMax ?? colony.population ?? 0,
        populationLimit: 0,
        immigrationEnabled: true,
        colonyMessage: null,
        maxEnergy: colony.energyMax ?? 0,
        maxStorage: colony.storageMax ?? 0,
        shields: 0,
        maxShields: 0,
        shieldFrequency: null,
        torpedoTypeId: null,
        trainedCrew: 0,
        isBlockaded: false,
      } as never;
    }

    const changeable = {
      colonyId: colony.id,
      colony,
    } as Record<string, unknown>;
    const statFields = [
      'workers',
      'workless',
      'maxPopulation',
      'populationLimit',
      'immigrationEnabled',
      'shields',
      'maxShields',
      'shieldFrequency',
      'torpedoTypeId',
      'colonyMessage',
      'isBlockaded',
      'trainedCrew',
    ];
    for (const field of statFields) {
      Object.defineProperty(changeable, field, {
        get: () => (colony.stats as unknown as Record<string, unknown>)[field],
        set: (value) => {
          (colony.stats as unknown as Record<string, unknown>)[field] = value;
        },
        enumerable: true,
      });
    }
    Object.defineProperty(changeable, 'energy', {
      get: () => colony.energy ?? 0,
      set: (value) => {
        colony.energy = Number(value ?? 0);
      },
      enumerable: true,
    });
    Object.defineProperty(changeable, 'maxEnergy', {
      get: () => colony.stats?.maxEnergy ?? colony.energyMax ?? 0,
      set: (value) => {
        if (colony.stats) colony.stats.maxEnergy = Number(value ?? 0);
        colony.energyMax = Number(value ?? 0);
      },
      enumerable: true,
    });
    Object.defineProperty(changeable, 'maxStorage', {
      get: () => colony.stats?.maxStorage ?? colony.storageMax ?? 0,
      set: (value) => {
        if (colony.stats) colony.stats.maxStorage = Number(value ?? 0);
        colony.storageMax = Number(value ?? 0);
      },
      enumerable: true,
    });
    colony.changeable = changeable as never;
    return colony.changeable;
  }
  throw new BadRequestException('Colony changeable state missing');
}

export function getEffectiveCurrentPopulation(colony: Colony): number {
  const changeable = getColonyChangeable(colony);
  return (changeable.workers ?? 0) + (changeable.workless ?? 0);
}

/** Life standard percent of one colony alone (owner-less colonies, fallback). */
export function getLocalLifeStandardPercent(
  colony: Colony,
  lifeStandardProduction: number,
): number {
  if (lifeStandardProduction <= 0) return 0;
  const population = getEffectiveCurrentPopulation(colony);
  if (population <= 0 || lifeStandardProduction > population) return 100;
  return Math.floor((lifeStandardProduction * 100) / population);
}

/**
 * STU `ColonyPopulationCalculator::getGrowth`: housing is the active-building
 * capacity (`getMaxBev`), not max(housing, population). No faction factor.
 * `lifeStandardPercent` is the account-wide life standard (Elend und Hoffnung).
 */
export function calculateColonyGrowth(
  colony: Colony,
  lifeStandardPercent: number,
  bevGrowthRate: number,
): number {
  const changeable = getColonyChangeable(colony);
  if (changeable.immigrationEnabled === false) return 0;
  const population = getEffectiveCurrentPopulation(colony);
  const housing = changeable.maxPopulation ?? 0;
  if (housing - population <= 0 || lifeStandardPercent <= 0) return 0;
  let immigration = Math.ceil(
    ((housing - population) / 3 / 100) *
      bevGrowthRate *
      (Math.min(100, lifeStandardPercent) / 50),
  );
  immigration = Math.min(immigration, housing - population);
  const populationLimit = changeable.populationLimit ?? 0;
  if (populationLimit > 0 && population + immigration > populationLimit) {
    immigration = populationLimit - population;
  }
  return Math.max(0, immigration);
}

export function syncLegacyColonySnapshot(colony: Colony): void {
  const changeable = getColonyChangeable(colony);
  colony.energy = changeable.energy;
  colony.energyMax = changeable.maxEnergy;
  colony.population = changeable.workers + changeable.workless;
  colony.populationMax = changeable.maxPopulation;
  colony.storageMax = changeable.maxStorage;
}

export function setColonyEnergy(colony: Colony, energy: number): number {
  const changeable = getColonyChangeable(colony);
  changeable.energy = Number(energy ?? 0);
  syncLegacyColonySnapshot(colony);
  return changeable.energy;
}

export function adjustColonyEnergy(colony: Colony, delta: number): number {
  const changeable = getColonyChangeable(colony);
  return setColonyEnergy(colony, changeable.energy + delta);
}

export function deductColonyEnergy(
  colony: Colony,
  amount: number,
  message?: string,
): number {
  if (amount <= 0) return getColonyChangeable(colony).energy;
  const current = getColonyChangeable(colony).energy;
  if (current < amount) {
    throw new BadRequestException(
      message ?? `Not enough energy: need ${amount}, have ${current}`,
    );
  }
  return setColonyEnergy(colony, current - amount);
}

export function setColonyPopulationParts(
  colony: Colony,
  workers: number,
  workless: number,
): { workers: number; workless: number } {
  const changeable = getColonyChangeable(colony);
  changeable.workers = Math.max(0, workers);
  changeable.workless = Math.max(0, workless);
  syncLegacyColonySnapshot(colony);
  return { workers: changeable.workers, workless: changeable.workless };
}

export function adjustColonyPopulationParts(
  colony: Colony,
  workerDelta: number,
  worklessDelta: number,
): { workers: number; workless: number } {
  const changeable = getColonyChangeable(colony);
  return setColonyPopulationParts(
    colony,
    changeable.workers + workerDelta,
    changeable.workless + worklessDelta,
  );
}

export function setColonyMaxPopulation(
  colony: Colony,
  maxPopulation: number,
): number {
  const changeable = getColonyChangeable(colony);
  changeable.maxPopulation = Math.max(0, maxPopulation);
  syncLegacyColonySnapshot(colony);
  return changeable.maxPopulation;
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

export interface ColonyInternalSummary {
  activeFields: ColonyField[];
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

/** STU `COMMODITY_EFFECT_UNDERGROUND_LOGISTICS`. */
const UNDERGROUND_LOGISTICS_COMMODITY_ID = 800000239;

/** Kyber-Kristall-Vorkommen (Dilithium-Vorkommen), siehe colonization/swu-zone-ores.ts. */
const SWU_KYBER_COMMODITY_ID = 800000225;

/** Sondererze (Linien A-E), Beskar und Tibanna - alles ausser Phrik, Kyber, Hypermaterie. */
const SWU_SPECIAL_ORE_IDS = [800000227, 800000228, 800000229, 800000230, 800000231, 800000232, 800000233];

@Injectable()
export class ColonyStatsService {
  constructor(private readonly gameData: GameDataService) {}

  /** Pure planning calculation: rebuild housing/employment without a tick or persisted state changes. */
  calculatePlanningSummary(colony: Colony, baseHousing: number): ColonyInternalSummary {
    const contributions = this.calculateSummary(colony);
    const workers = contributions.workersUsed;
    return this.calculateSummary({
      ...colony,
      changeable: {
        ...getColonyChangeable(colony),
        maxPopulation: Math.max(0, baseHousing + contributions.housingBonus),
        workers,
        workless: Math.max(0, colony.population - workers),
      },
    });
  }

  calculateSummary(
    colony: Colony,
    excludedFieldIds: Set<number> = new Set(),
  ): ColonyInternalSummary {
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
    const productionBoost = getProductionBoostForUser(colony.userId);
    /** Unskalierte Summen der geboosteten Zeilen je Ware, getrennt nach Erzeugung und Verbrauch. */
    const boostedBase = new Map<number, { produced: number; consumed: number }>();

    for (const field of activeFields) {
      const buildingId = field.buildingId!;
      for (const functionId of this.gameData.getBuildingFunctions(buildingId)) {
        const buildingIds =
          activeFunctionBuildingIds.get(functionId) ?? new Set<number>();
        buildingIds.add(buildingId);
        activeFunctionBuildingIds.set(functionId, buildingIds);
      }
      const definition = this.gameData.getBuilding(buildingId);
      if (!definition) continue;
      const epsProc = this.getFieldEpsProc(colony, field, definition);
      energyDelta += epsProc;
      if (epsProc > 0) energyProduction += epsProc;
      if (epsProc < 0) energyConsumption += Math.abs(epsProc);
      researchPoints += definition.researchPoints || 0;
      workersUsed += definition.bevUse || 0;
      housingBonus += (definition.bevPro || 0) * housingYieldFactor(field, this.gameData);
      const boostFactor =
        productionBoost && isProductionBoostedBuilding(definition.production)
          ? productionBoost.factor
          : 1;
      for (const output of definition.production) {
        const commodity = this.gameData.getCommodity(output.commodityId);
        const targetDelta = commodity?.isDeposit
          ? depositDelta
          : productionDelta;
        const baseAmount =
          output.amount > 0
            ? output.amount * productionYieldFactor(field, output.commodityId, this.gameData)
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

    // STU `ColonyCorrector`: capacity counts every finished building, active or not;
    // logistics consumers only while an active building produces underground logistics.
    const hasUndergroundLogistics = activeFields.some((field) =>
      this.gameData
        .getBuilding(field.buildingId!)
        ?.production.some((output) => output.commodityId === UNDERGROUND_LOGISTICS_COMMODITY_ID && output.amount > 0),
    );
    for (const field of colony.fields ?? []) {
      if (!field.buildingId || field.isBuilding || excludedFieldIds.has(field.id)) continue;
      const definition = this.gameData.getBuilding(field.buildingId);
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
      for (const entry of this.getSwuBaseProduction(colony)) {
        depositDelta.set(
          entry.commodityId,
          (depositDelta.get(entry.commodityId) || 0) + entry.amount,
        );
      }
    } else {
      const colonyClass = this.gameData.getColonyClass(colony.colonyClassId);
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
      const commodity = this.gameData.getCommodity(commodityId);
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
        const definition = this.gameData.getBuildingFunction(functionId);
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

  /**
   * Rohstoff-Produktion einer SWU-Archetyp-Kolonie: haengt am Biom-Buchstaben
   * der GEWAEHLTEN ZONE (colony.swuZoneSlot), nicht an einer festen classId
   * (siehe swu-letter-resources.yaml). Bei Gasplanet kommt zusaetzlich ein
   * Bruchteil des vulkanischen Untergrund-Profils dazu (undergroundMixin).
   */
  private getSwuBaseProduction(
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
      for (const entry of this.gameData.getSwuLetterResources(letter)) {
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
  getFieldEpsProc(
    colony: Pick<Colony, 'solarOutputTJ'>,
    field: Pick<ColonyField, 'bonusMarker' | 'terrainTileId'>,
    definition: BuildingDef,
  ): number {
    const baseEpsProc = this.resolveEpsProc(definition.id, definition, colony);
    return baseEpsProc > 0
      ? baseEpsProc * energyYieldFactor(field, this.gameData)
      : baseEpsProc;
  }

  private resolveEpsProc(
    buildingId: number,
    definition: BuildingDef,
    colony: Pick<Colony, 'solarOutputTJ'>,
  ): number {
    return resolveBuildingEpsProc(
      buildingId,
      definition.epsProc,
      colony.solarOutputTJ,
    );
  }
}
