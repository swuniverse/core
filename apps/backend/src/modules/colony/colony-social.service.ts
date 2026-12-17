import { Injectable } from '@nestjs/common';
import { Colony } from './entities/colony.entity';
import {
  effectAmount,
  lifeStandardPercent,
  poolLifeStandard,
  type AccountLifeStandard,
  type ColonyEffectsView,
} from './colony-balance';
import { getEffectiveCurrentPopulation } from './colony-stats.service';
import { GameDataService } from '../game-data/game-data.service';

export interface SocialEffectValue {
  commodityId: number;
  name: string;
  value: number;
}

export interface LifeStandardValue extends SocialEffectValue {
  absolute: number;
  percent: number;
}

export type { AccountLifeStandard };

export interface MiseryBreakdown {
  /** Workers of misery-causing buildings (farms, breweries). */
  workers: number;
  fromWorkers: number;
  fromUpgrades: number;
  fromHousing: number;
  total: number;
}

export interface GeneratedCrewInput {
  primaryEffect: number;
  secondaryEffect: number;
  negativeEffect: number;
  workers: number;
  lifeStandardPercent: number;
}

@Injectable()
export class ColonySocialService {
  constructor(private readonly gameData: GameDataService) {}

  getLifeStandard(
    colony: Colony,
    summary: ColonyEffectsView,
  ): LifeStandardValue {
    const commodityId =
      this.requireSocialEffects().lifeStandardCommodityId;
    const absolute = effectAmount(summary, commodityId);
    const percent = lifeStandardPercent(getEffectiveCurrentPopulation(colony), absolute);
    const commodity = this.gameData.getCommodity(commodityId);
    return {
      commodityId,
      name: commodity?.name ?? 'Grundversorgung',
      value: absolute,
      absolute,
      percent,
    };
  }

  /** Life standard production of one colony (may be 0, never negative). */
  getLifeStandardProduction(summary: ColonyEffectsView): number {
    const commodityId =
      this.requireSocialEffects().lifeStandardCommodityId;
    return Math.max(0, effectAmount(summary, commodityId));
  }

  /** Workers of one owner covered by the pooled life standard. */
  getSatisfiedWorkerCount(account: AccountLifeStandard): number {
    return Math.max(0, Math.min(account.workers, account.absolute));
  }

  getPositivePrimaryEffect(
    summary: ColonyEffectsView,
    factionKey?: string,
  ): SocialEffectValue {
    const commodityId =
      this.getSocialCommodityIds(factionKey).primaryEffectCommodityId;
    const commodity = this.gameData.getCommodity(commodityId);
    return {
      commodityId,
      name: commodity?.name ?? `Effekt #${commodityId}`,
      value: effectAmount(summary, commodityId),
    };
  }

  getPositiveSecondaryEffect(
    summary: ColonyEffectsView,
    factionKey?: string,
  ): SocialEffectValue {
    const commodityId =
      this.getSocialCommodityIds(factionKey).secondaryEffectCommodityId;
    const commodity = this.gameData.getCommodity(commodityId);
    return {
      commodityId,
      name: commodity?.name ?? `Effekt #${commodityId}`,
      value: effectAmount(summary, commodityId),
    };
  }

  getNegativeEffect(population: number): number {
    return Math.ceil(Math.max(0, population) / 70);
  }

  /**
   * Elend und Hoffnung: misery of one colony.
   * - workers: ceil(workers of active farms, breweries etc. / workersPerPoint)
   * - upgrades: fixed extra points (e.g. +2 per Genetik upgrade)
   * - housing: ceil(housing of each dome / housingPerPoint)
   * Only active, finished buildings count.
   */
  getMiseryBreakdown(colony: Colony): MiseryBreakdown {
    const config = this.gameData.getSocialEffects()?.misery;
    const empty = { workers: 0, fromWorkers: 0, fromUpgrades: 0, fromHousing: 0, total: 0 };
    if (!config) return empty;
    const workerIds = new Set(config.workerBuildingIds ?? []);
    const housingIds = new Set(config.housingBuildingIds ?? []);
    const extra = config.extraPoints ?? {};
    let workers = 0;
    let fromUpgrades = 0;
    let fromHousing = 0;
    for (const field of colony.fields ?? []) {
      if (field.buildingId == null || !field.isActive || field.isBuilding) continue;
      const id = field.buildingId;
      const definition = this.gameData.getBuilding(id);
      if (workerIds.has(id)) workers += Math.max(0, definition?.bevUse ?? 0);
      fromUpgrades += Math.max(0, extra[id] ?? 0);
      if (housingIds.has(id) && (config.housingPerPoint ?? 0) > 0) {
        fromHousing += Math.ceil(
          Math.max(0, definition?.bevPro ?? 0) / config.housingPerPoint!,
        );
      }
    }
    const perPoint = config.workersPerPoint ?? 10;
    const fromWorkers = perPoint > 0 ? Math.ceil(workers / perPoint) : 0;
    return {
      workers,
      fromWorkers,
      fromUpgrades,
      fromHousing,
      total: fromWorkers + fromUpgrades + fromHousing,
    };
  }

  getMisery(colony: Colony): number {
    return this.getMiseryBreakdown(colony).total;
  }

  /**
   * Whether misery already lowers the crew. Until the Elend block goes live
   * it is only calculated and shown.
   */
  miseryAffectsCrew(): boolean {
    return this.gameData.getSocialEffects()?.misery?.affectsCrew === true;
  }

  /** Negative effect used for the crew: population share, plus misery once active. */
  getTotalNegativeEffect(colony: Colony): number {
    return (
      this.getNegativeEffect(colony.population ?? 0) +
      (this.miseryAffectsCrew() ? this.getMisery(colony) : 0)
    );
  }

  calculateGeneratedCrew(input: GeneratedCrewInput): number {
    const effectivePositive = Math.min(
      Math.max(
        input.primaryEffect -
          4 * Math.max(0, input.negativeEffect - input.secondaryEffect),
        0,
      ),
      input.workers,
    );
    return Math.floor(
      10 + (effectivePositive / 5) * (input.lifeStandardPercent / 100),
    );
  }

  /**
   * Local crew limit. `lifeStandardPercent` is the account-wide value; without
   * it the colony's own life standard is used (colonies without owner).
   */
  calculateLocalCrewLimit(
    colony: Colony,
    summary: ColonyEffectsView,
    factionKey?: string,
    lifeStandardPercent?: number,
  ): number {
    const workers = this.getWorkers(colony, summary);
    const primary = this.getPositivePrimaryEffect(summary, factionKey);
    const secondary = this.getPositiveSecondaryEffect(summary, factionKey);
    const negative = this.getTotalNegativeEffect(colony);
    return this.calculateGeneratedCrew({
      primaryEffect: primary.value,
      secondaryEffect: secondary.value,
      negativeEffect: negative,
      workers,
      lifeStandardPercent:
        lifeStandardPercent ?? this.getLifeStandard(colony, summary).percent,
    });
  }

  buildSocialSummary(
    colony: Colony,
    summary: ColonyEffectsView,
    global: {
      globalCrewLimit: number;
      crewOnShips: number;
      availableCrewOnColony: number;
      inTraining: number;
      trainableRemaining: number;
    },
    factionKey?: string,
    account?: AccountLifeStandard,
  ) {
    const primary = this.getPositivePrimaryEffect(summary, factionKey);
    const secondary = this.getPositiveSecondaryEffect(summary, factionKey);
    const populationEffect = this.getNegativeEffect(colony.population ?? 0);
    const miseryBreakdown = this.getMiseryBreakdown(colony);
    const misery = miseryBreakdown.total;
    const miseryActive = this.miseryAffectsCrew();
    const negativeEffect = populationEffect + (miseryActive ? misery : 0);
    const lifeStandard = this.getLifeStandard(colony, summary);
    const workers = this.getWorkers(colony, summary);
    const accountLifeStandard: AccountLifeStandard =
      account ??
      poolLifeStandard([{ absolute: lifeStandard.absolute, population: getEffectiveCurrentPopulation(colony), workers }]);
    const generatedCrew = this.calculateGeneratedCrew({
      primaryEffect: primary.value,
      secondaryEffect: secondary.value,
      negativeEffect,
      workers,
      lifeStandardPercent: accountLifeStandard.percent,
    });
    return {
      local: {
        primaryEffect: primary,
        secondaryEffect: secondary,
        negativeEffect,
        populationEffect,
        misery,
        miseryBreakdown,
        miseryActive,
        lifeStandard,
        accountLifeStandard,
        generatedCrew,
        workers,
        population: colony.population ?? 0,
      },
      global,
      calculatorDefaults: {
        primaryEffect: primary.value,
        secondaryEffect: secondary.value,
        negativeEffect,
        misery: miseryActive ? misery : 0,
        workers,
        lifeStandardAbsolute: accountLifeStandard.absolute,
        accountPopulation: accountLifeStandard.population,
        population: colony.population ?? 0,
        generatedCrew,
      },
    };
  }

  /**
   * Workers of a colony. colony_changeable is the live value; colony_stats can be
   * stale (e.g. 0 workers on old colonies), which capped the crew at its base 10.
   */
  private getWorkers(colony: Colony, summary: ColonyEffectsView): number {
    return colony.changeable?.workers ?? colony.stats?.workers ?? summary.workersUsed;
  }

  private requireSocialEffects() {
    const config = this.gameData.getSocialEffects();
    if (!config) throw new Error('Sozialkatalog fehlt');
    return config;
  }

  private getSocialCommodityIds(factionKey?: string) {
    const socialEffects = this.requireSocialEffects();
    return (factionKey && socialEffects.factions[factionKey]) || socialEffects.fallback;
  }
}
