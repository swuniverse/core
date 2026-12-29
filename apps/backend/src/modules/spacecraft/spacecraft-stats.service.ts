import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GameDataService, ModuleDef } from '../game-data/game-data.service';
import { hasFixedHull } from '../game-data/ship-class-rules';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { reactorFuelProfile } from './reactor-fuel-profile';

export interface CalculatedSpacecraftStats {
  hullMax: number;
  shieldsMax: number;
  energyMax: number;
  warpSpeed: number;
  crewMax: number;
  cargoMax: number;
  batteryMax: number;
  epsMax: number;
  reactorOutput: number;
  warpdriveMax: number;
  evadeChance: number;
}

/** Award `ASTRO_DROID_*` (Astro-Droide): Hyperantrieb +5 %, rounded up. */
export const WARPDRIVE_AWARD_PREFIX = 'ASTRO_DROID_';
export const WARPDRIVE_AWARD_FACTOR = 1.05;

@Injectable()
export class SpacecraftStatsService {
  constructor(
    private readonly gameData: GameDataService,
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  /** Player-specific factor on the maximum Hyperantrieb (awards); pass it to `applyStats`. */
  async warpdriveFactor(
    userId: number | null | undefined,
    source: Pick<DataSource, 'query'> | undefined = this.dataSource,
  ): Promise<number> {
    if (userId == null || !source) return 1;
    const rows: unknown[] = await source.query(
      `SELECT 1 FROM "user_awards" WHERE "userId" = $1 AND "awardKey" LIKE $2 LIMIT 1`,
      [userId, `${WARPDRIVE_AWARD_PREFIX}%`],
    );
    return rows.length > 0 ? WARPDRIVE_AWARD_FACTOR : 1;
  }

  calculateStats(
    shipClass: ShipClassDef,
    modules: SpacecraftModule[] = [],
  ): CalculatedSpacecraftStats {
    const stats: CalculatedSpacecraftStats = {
      hullMax: shipClass.hullBase,
      shieldsMax: shipClass.shieldBase,
      energyMax: shipClass.epsBase,
      warpSpeed: shipClass.warpdriveBase,
      crewMax: shipClass.crewMax,
      cargoMax: shipClass.cargoCapacity,
      batteryMax: shipClass.batteryBase,
      epsMax: shipClass.epsBase,
      reactorOutput: shipClass.reactorBase,
      warpdriveMax: shipClass.warpdriveBase,
      evadeChance: shipClass.evadeBase,
    };

    let enginePercent: number | null = null;
    for (const module of modules) {
      if (!module.isActive || module.integrity <= 0) continue;
      const definition = this.findModuleDefinition(module.moduleType);
      if (!definition) continue;
      this.applyModule(stats, definition, module.level, shipClass);
      if (definition.category === 'SUBLIGHT_ENGINE') {
        enginePercent = (enginePercent ?? 0) + engineEvadePercent(definition.public.baseEvadeChance, module.level, shipClass.sizeClass);
      }
    }
    // Mass-produced fighters have a shield and a hyperdrive only if one is installed; the class values are for the older ones.
    if (this.gameData.isMassProduced?.(shipClass)) {
      const installed = new Set(modules.map((module) => this.findModuleDefinition(module.moduleType)?.category));
      if (!installed.has('SHIELDS')) stats.shieldsMax = 0;
      if (!installed.has('HYPERDRIVE')) stats.warpSpeed = stats.warpdriveMax = 0;
    }
    if (enginePercent !== null) stats.evadeChance = evadeWithEngine(shipClass.evadeBase, enginePercent);
    // Hull classes have fixed modules and a fixed hull: the hull is a class value and never grows with modules.
    if (hasFixedHull(shipClass.buildMode)) stats.hullMax = shipClass.hullBase;

    return stats;
  }

  applyStats(
    ship: Spacecraft,
    shipClass: ShipClassDef,
    modules: SpacecraftModule[] = [],
    warpdriveFactor = 1,
  ): Spacecraft {
    const stats = this.calculateStats(shipClass, modules);
    ship.hullMax = stats.hullMax;
    ship.shieldsMax = stats.shieldsMax;
    ship.energyMax = stats.energyMax;
    ship.warpSpeed = stats.warpSpeed;
    // STU SpacecraftCrewCalculator::getMaxCrewCountByShip: never below the crew the ship needs.
    ship.crewMax = Math.max(stats.crewMax, ship.crewRequired ?? 0);
    ship.cargoMax = stats.cargoMax;
    ship.batteryMax = stats.batteryMax;
    ship.epsMax = stats.epsMax;
    ship.reactorOutput = stats.reactorOutput;
    const reactorProfile = reactorFuelProfile(modules);
    ship.reactorFuelMax = Math.max(
      0,
      stats.reactorOutput * reactorProfile.capacityMultiplier,
    );
    ship.reactorFuel = Math.min(ship.reactorFuel ?? 0, ship.reactorFuelMax);
    ship.warpdriveMax =
      warpdriveFactor === 1
        ? stats.warpdriveMax
        : Math.ceil(stats.warpdriveMax * warpdriveFactor);
    ship.evadeChance = stats.evadeChance;

    ship.hull = Math.min(ship.hull, ship.hullMax);
    ship.shields = Math.min(ship.shields, ship.shieldsMax);
    ship.energy = Math.min(ship.energy, ship.energyMax);
    ship.crew = Math.min(ship.crew, ship.crewMax);
    ship.battery = Math.min(ship.battery, ship.batteryMax);
    return ship;
  }

  private findModuleDefinition(moduleType: string): ModuleDef | undefined {
    return this.gameData
      .getAllModules()
      .find((definition) => definition.name === moduleType);
  }

  private applyModule(
    stats: CalculatedSpacecraftStats,
    definition: ModuleDef,
    level: number,
    shipClass: ShipClassDef,
  ): void {
    const publicStats = definition.public as Record<string, unknown>;
    const secretStats = definition.secret as Record<string, unknown>;
    const levelScale = 1 + (Math.max(1, level) - 1) * 0.2;
    const scaled = (value: unknown) =>
      typeof value === 'number' ? Math.round(value * levelScale) : 0;

    if (definition.name === 'Crewtransport-Modul') {
      const crewCapacity = publicStats.baseCrewCapacity;
      if (typeof crewCapacity === 'number') {
        stats.crewMax += crewCapacity * Math.max(1, level);
      }
    }

    switch (definition.category) {
      case 'HULL':
        stats.hullMax += percentOfHull(shipClass.hullBase, publicStats.baseHullPoints, level, shipClass.sizeClass);
        break;
      case 'SHIELDS':
        stats.shieldsMax += percentOfHull(shipClass.shieldBase, secretStats.baseShieldStrength, level, shipClass.sizeClass);
        break;
      case 'SPECIAL': {
        const epsCapacity = scaled(publicStats.baseEpsCapacity);
        if (epsCapacity > 0) {
          stats.epsMax += epsCapacity;
          stats.energyMax = stats.epsMax;
          stats.batteryMax += Math.round(epsCapacity / 3);
          break;
        }
        const reactorOutput = scaled(publicStats.baseReactorOutput);
        if (reactorOutput > 0) {
          stats.reactorOutput += reactorOutput;
          break;
        }
        stats.energyMax += scaled(publicStats.baseEnergyOutput);
        stats.epsMax = stats.energyMax;
        break;
      }
      case 'SUBLIGHT_ENGINE':
        // The drive changes the hull's evade value relatively, see engineEvadePercent (applied in calculateStats).
        break;
      case 'HYPERDRIVE':
        stats.warpdriveMax += scaled(publicStats.baseWarpdriveCapacity);
        break;
      case 'CARGO':
        stats.cargoMax += scaled(publicStats.baseCargoCapacity);
        break;
      default:
        break;
    }
  }
}

/** Percentage points an armour or shield module gains per level above the size of the hull, and loses per level below. */
export const PERCENT_PER_LEVEL = 3;

/**
 * What an armour or shield module adds: its value (`baseHullPoints`, `baseShieldStrength`) is a percentage of the
 * class value at the standard level (module level = size of the hull), so it counts the same on every ship size.
 */
export function percentOfHull(classValue: number, percent: unknown, level: number, sizeClass: number | null | undefined): number {
  if (typeof percent !== 'number' || percent <= 0) return 0;
  const standard = Math.max(1, sizeClass ?? level);
  return Math.round((classValue * Math.max(0, percent + PERCENT_PER_LEVEL * (level - standard))) / 100);
}

/**
 * How much a sublight drive changes the evade chance of the hull, in percent of the hull value: the standard drive
 * (module level = size of the hull) leaves it as it is, each level above adds 10 %, each below takes 10 %. A faction
 * drive carries its bonus in `baseEvadeChance` (percent) on top: 10 at the standard level, so 0 below and 20 above.
 */
export function engineEvadePercent(factionBonus: unknown, level: number, sizeClass: number | undefined): number {
  const standard = sizeClass ?? level;
  return 10 * (level - standard) + (typeof factionBonus === 'number' ? factionBonus : 0);
}

/** The evade chance stays a whole number: the change is rounded away from zero (10 % of 1 is still 1). */
export function evadeWithEngine(hullEvade: number, percent: number): number {
  const change = Math.ceil((hullEvade * Math.abs(percent)) / 100);
  return Math.max(0, hullEvade + (percent < 0 ? -change : change));
}
