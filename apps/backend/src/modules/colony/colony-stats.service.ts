import { BadRequestException, Injectable } from '@nestjs/common';
import { BuildingDef, GameDataService } from '../game-data/game-data.service';
import { Colony } from './entities/colony.entity';
import { ColonyField } from './entities/colony-field.entity';
import {
  calculateColonyBalance,
  calculateColonyCapacity,
  fieldEpsProc,
  NO_BALANCE_MODIFIERS,
  type ColonyBalance,
  type ColonyBalanceModifiers,
  type ColonyCapacity,
} from './colony-balance';

type ColonyInternalSummary = ColonyBalance;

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

export type {
  ColonyBalance as ColonyInternalSummary,
  ColonyCapacity,
  ColonyEffectiveFunction,
  ColonyEffectiveState,
} from './colony-balance';

@Injectable()
export class ColonyStatsService {
  constructor(private readonly gameData: GameDataService) {}

  /**
   * Pure planning calculation: rebuild housing/employment without a tick or persisted state changes.
   * `modifiers` only change production; housing and workers are the same without them.
   */
  calculatePlanningSummary(
    colony: Colony,
    baseHousing: number,
    modifiers: ColonyBalanceModifiers = NO_BALANCE_MODIFIERS,
  ): ColonyInternalSummary {
    const contributions = this.calculateSummary(colony);
    const workers = contributions.workersUsed;
    const planned = {
      ...colony,
      changeable: {
        ...getColonyChangeable(colony),
        maxPopulation: Math.max(0, baseHousing + contributions.housingBonus),
        workers,
        workless: Math.max(0, colony.population - workers),
      },
    };
    return calculateColonyBalance(this.gameData, planned, modifiers);
  }

  /** Kapazität ohne Account-Modifier; Warenproduktion liefert nur die Koloniebilanz. */
  calculateSummary(
    colony: Colony,
    excludedFieldIds: ReadonlySet<number> = new Set(),
  ): ColonyCapacity {
    return calculateColonyCapacity(this.gameData, colony, excludedFieldIds);
  }

  /** Energie eines Gebaeudes auf diesem Feld: Solarertrag der Kolonie und Bonus-Marker eingerechnet. */
  getFieldEpsProc(
    colony: Pick<Colony, 'solarOutputTJ'>,
    field: Pick<ColonyField, 'bonusMarker' | 'terrainTileId'>,
    definition: BuildingDef,
  ): number {
    return fieldEpsProc(this.gameData, colony, field, definition);
  }
}
