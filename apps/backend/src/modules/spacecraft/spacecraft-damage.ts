import type { SpacecraftRuntimeSystemKey } from '@swuniverse/shared';
import type { Spacecraft } from './entities/spacecraft.entity';

/** Port of STU `DamageWrapper` as far as non-combat damage needs it. */
export interface DamageRequest {
  netDamage: number;
  isCrit: boolean;
  /** Percent of the net damage that reaches the hull. */
  hullDamageFactor: number;
  /** Percent of the net damage that reaches the shields. */
  shieldDamageFactor: number;
  /** Runtime systems that may be hit; `null` allows every system. */
  targetSystems: readonly string[] | null;
  /** STU `DamageWrapper::isShieldPenetration`: the projectile ignores the shields. */
  shieldPenetration?: boolean;
}

export interface DamageRandom {
  integer(min: number, max: number): number;
}

type SystemState = { active?: boolean; integrity?: number };

/** Persistent JSONB timer shared by combat and field/anomaly damage. */
export function recordSpacecraftShieldHit(ship: Pick<Spacecraft, 'runtimeSystems'>, now = Date.now()): void {
  const shields = ship.runtimeSystems?.SHIELDS as { regenerationStartedAt?: number } | undefined;
  if (shields) shields.regenerationStartedAt = now;
}

/** STU DamageWrapper: consume net damage against active shields first, then
 * apply the hull factor only to the remainder. No fixed leakage/efficiency.
 * Pure calculation shared by combat and field/anomaly damage.
 */
export function splitSpacecraftDamage(
  ship: Pick<Spacecraft, 'shields' | 'runtimeSystems'>,
  damage: Pick<DamageRequest, 'netDamage' | 'shieldDamageFactor' | 'hullDamageFactor'>,
): { shieldDamage: number; remainingNetDamage: number; hullDamage: number } {
  const systems = ship.runtimeSystems as Record<string, SystemState> | null;
  let remainingNetDamage = Math.max(0, damage.netDamage);
  let shieldDamage = 0;
  if (systems?.SHIELDS?.active && (systems.SHIELDS.integrity ?? 100) > 0 && ship.shields > 0) {
    const factor = Math.max(0, damage.shieldDamageFactor) / 100;
    const needed = factor > 0
      ? Math.min(remainingNetDamage, Math.ceil(ship.shields / factor))
      : remainingNetDamage;
    shieldDamage = Math.trunc(Math.min(ship.shields, needed * factor));
    remainingNetDamage -= needed;
  }
  return {
    shieldDamage,
    remainingNetDamage,
    hullDamage: Math.round(remainingNetDamage * damage.hullDamageFactor / 100),
  };
}

/** German player-facing names of the runtime systems. */
export const SYSTEM_NAMES: Record<SpacecraftRuntimeSystemKey, string> = {
  SHIELDS: 'Schilde',
  REACTOR: 'Reaktor',
  EPS: 'Energiesystem',
  WARPDRIVE: 'Hyperantrieb',
  SUBLIGHT_DRIVE: 'Sublichtantrieb',
  LONG_RANGE_SENSORS: 'Langstreckensensoren',
  SHORT_RANGE_SENSORS: 'Nahbereichssensoren',
  COMPUTER: 'Navigationscomputer',
  WEAPONS: 'Strahlenwaffen',
  TORPEDO_BANK: 'Projektilwaffe',
  SPECIAL: 'Spezialsysteme',
  ASTROMETRY_LAB: 'Astrometrie-Labor',
  CLOAK: 'Tarnung',
  TRACTOR_BEAM: 'Traktorstrahl',
  REACTOR_CHARGE_TRANSFER: 'Reaktorladungstransfer',
  HYPERDRIVE_BOOSTER: 'Hyperantriebs-Notladegerät',
  SUBSPACE_SCANNER: 'Subraumfeldsensoren',
  TACHYON_SCANNER: 'Gravitationswellenscanner',
  MATRIX_SCANNER: 'Matrixsensoren',
  TRACKER: 'Peilsender',
  HYPERSPACE_COIL: 'Hyperraum-Spule',
  RESOURCE_COLLECTOR: 'Ressourcen-Kollektor',
  RESOURCE_CONVERTER: 'Molekular-Raffinerie',
  SHUTTLE_RAMP: 'Schiffshangar',
  COLONY_SPHERE: 'Kolonisierungssphäre',
  LIFE_SUPPORT: 'Lebenserhaltung',
  DEFLECTOR: 'Deflektor',
  BEAM_BLOCKER: 'Transferblocker',
  UPLINK: 'Kooperationsuplink',
};

/**
 * STU `ApplyDamage` with `SystemDamage`: shields first, then hull, critical
 * hits and system damage on the runtime systems. Mutates the spacecraft;
 * persisting and destruction stay with the caller.
 */
export class SpacecraftDamage {
  constructor(private readonly random: DamageRandom, private readonly clock: () => number = Date.now) {}

  apply(ship: Spacecraft, request: DamageRequest, info: string[]): { destroyed: boolean } {
    const damage = { ...request };
    if (damage.netDamage <= 0) return { destroyed: false };
    const systems = this.systems(ship);
    if (systems.SHIELDS?.active && ship.shields > 0) {
      if (damage.shieldPenetration) info.push('- Projektil hat Schilde durchdrungen!');
      else this.damageShields(ship, systems, damage, info);
    }
    if (damage.netDamage <= 0) return { destroyed: false };

    let hullDamage = Math.round((damage.netDamage / 100) * damage.hullDamageFactor);
    // STU RPG module: the hull stops at 10 % and the ship is disabled.
    // Deliberate deviation: STU heals ships already below 10 %, we never do.
    const disabledHull = Math.round((ship.hullMax / 100) * 10);
    const disables = ship.rpgPlotId != null && ship.hull - hullDamage < disabledHull;
    if (disables) hullDamage = Math.max(0, ship.hull - disabledHull);
    if (ship.hull > hullDamage) {
      if (hullDamage > 0) this.damageHull(ship, systems, damage, hullDamage, info);
      if (disables) {
        ship.disabled = true;
        info.push('-- Das Schiff wurde kampfunfähig gemacht');
      }
      return { destroyed: false };
    }
    if (damage.isCrit) info.push('- Kritischer Hüllen-Treffer');
    info.push(`- Hüllenschaden: ${hullDamage}`);
    info.push('-- Das Schiff wurde zerstört!');
    ship.hull = 0;
    return { destroyed: true };
  }

  private damageShields(ship: Spacecraft, systems: Record<string, SystemState>, damage: DamageRequest, info: string[]): void {
    const split = splitSpacecraftDamage(ship, damage);
    recordSpacecraftShieldHit(ship, this.clock());
    const absorbed = split.shieldDamage;
    damage.netDamage = split.remainingNetDamage;
    if (absorbed >= ship.shields) {
      info.push(`- Schildschaden: ${ship.shields}`);
      info.push('-- Schilde brechen zusammen!');
      if (systems.SHIELDS) systems.SHIELDS.active = false;
      ship.shields = 0;
      return;
    }
    ship.shields -= absorbed;
    info.push(`- Schildschaden: ${absorbed} - Status: ${ship.shields}`);
  }

  private damageHull(ship: Spacecraft, systems: Record<string, SystemState>, damage: DamageRequest, hullDamage: number, info: string[]): void {
    if (damage.isCrit) this.criticalHit(ship, systems, damage, info);
    const before = ship.hull;
    ship.hull -= hullDamage;
    info.push(`- Hüllenschaden: ${hullDamage} - Status: ${ship.hull}`);
    if (!this.damageSystemsByHullLoss(ship, systems, damage, before, info)) {
      this.damageRandomSystem(systems, damage, info, Math.ceil((100 * hullDamage * this.random.integer(1, 5)) / ship.hullMax));
    }
  }

  /** STU `checkForDamagedShipSystems`: one system per lost sixth of the hull. */
  private damageSystemsByHullLoss(ship: Spacecraft, systems: Record<string, SystemState>, damage: DamageRequest, before: number, info: string[]): boolean {
    const count = Math.ceil((before * 6) / ship.hullMax) - Math.ceil((ship.hull * 6) / ship.hullMax);
    if (count === 0) return false;
    for (let index = 0; index < count; index++) this.damageRandomSystem(systems, damage, info);
    return true;
  }

  private criticalHit(ship: Spacecraft, systems: Record<string, SystemState>, damage: DamageRequest, info: string[]): void {
    const hullPercentage = (ship.hull / ship.hullMax) * 100;
    if (hullPercentage > 50) {
      const percent = this.random.integer(30, 60);
      info.push(`- Kritischer Hüllen-Treffer verursacht ${percent}% Systemschaden`);
      this.damageRandomSystem(systems, damage, info, percent);
      return;
    }
    const destructionChance = (50 - hullPercentage) / 50;
    if (this.random.integer(1, 100) <= destructionChance * 100) {
      const key = this.pickHealthySystem(systems, damage);
      if (key) {
        systems[key].integrity = 0;
        systems[key].active = false;
        info.push(`- Kritischer Hüllen-Treffer zerstört System: ${SYSTEM_NAMES[key as SpacecraftRuntimeSystemKey] ?? key}`);
      }
      return;
    }
    const percent = this.random.integer(50, 90);
    info.push(`- Kritischer Hüllen-Treffer verursacht ${percent}% Systemschaden`);
    this.damageRandomSystem(systems, damage, info, percent);
  }

  private damageRandomSystem(systems: Record<string, SystemState>, damage: DamageRequest, info: string[], percent?: number): void {
    const key = this.pickHealthySystem(systems, damage);
    if (!key) return;
    const amount = percent ?? this.random.integer(1, 70);
    const system = systems[key];
    const integrity = system.integrity ?? 100;
    if (integrity > amount) {
      system.integrity = integrity - amount;
      info.push(`- Folgendes System wurde beschädigt: ${SYSTEM_NAMES[key as SpacecraftRuntimeSystemKey] ?? key}`);
      return;
    }
    system.integrity = 0;
    system.active = false;
    info.push(`- Der Schaden zerstört folgendes System: ${SYSTEM_NAMES[key as SpacecraftRuntimeSystemKey] ?? key}`);
  }

  private pickHealthySystem(systems: Record<string, SystemState>, damage: DamageRequest): string | null {
    const healthy = Object.keys(systems)
      .filter((key) => damage.targetSystems == null || damage.targetSystems.includes(key))
      .filter((key) => (systems[key].integrity ?? 100) > 0)
      .sort();
    return healthy.length ? healthy[this.random.integer(0, healthy.length - 1)] : null;
  }

  private systems(ship: Spacecraft): Record<string, SystemState> {
    return ship.runtimeSystems as Record<string, SystemState>;
  }
}
