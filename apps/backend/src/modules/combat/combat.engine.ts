import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import {
  Spacecraft,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import {
  GameDataService,
  CombatFormulas,
  TorpedoTypeDef,
  TorpedoDamageType,
  ModuleDef,
} from '../game-data/game-data.service';
import { SpacecraftTorpedoService } from '../spacecraft/spacecraft-torpedo.service';
import { FieldEffect, type SpacecraftRuntimeSystemKey } from '@swuniverse/shared';
import {
  SpacecraftDamage,
  splitSpacecraftDamage,
} from '../spacecraft/spacecraft-damage';
import { getRuntimeSystemsForModule } from '../spacecraft/spacecraft-runtime-state.service';
import { moduleValue } from '../spacecraft/module-value';
import { CombatRandom } from './combat-random';
import { CombatCause, isOneWayCombat } from './combat-cause';

export enum CombatAction {
  ENERGY_HIT = 'ENERGY_HIT',
  ENERGY_MISS = 'ENERGY_MISS',
  PROJECTILE_HIT = 'PROJECTILE_HIT',
  PROJECTILE_MISS = 'PROJECTILE_MISS',
  SHIELD_ABSORB = 'SHIELD_ABSORB',
  HULL_DAMAGE = 'HULL_DAMAGE',
  SYSTEM_DAMAGED = 'SYSTEM_DAMAGED',
  SYSTEM_DISABLED = 'SYSTEM_DISABLED',
  SHIELD_REGEN = 'SHIELD_REGEN',
  CRITICAL_HIT = 'CRITICAL_HIT',
  DESTROYED = 'DESTROYED',
  ARMOR_ABSORB = 'ARMOR_ABSORB',
  WEAPON_SHIELD_MOD = 'WEAPON_SHIELD_MOD',
  FIELD_EFFECT = 'FIELD_EFFECT',
  PREPARATION = 'PREPARATION',
}

/** Combat kind of each STU `SpacecraftDamage` line; the rest are shield lines. */
const DAMAGE_LINE_ACTIONS: Array<[string, CombatAction]> = [
  ['-- Das Schiff wurde zerstört', CombatAction.DESTROYED],
  ['- Kritischer', CombatAction.CRITICAL_HIT],
  ['- Hüllenschaden', CombatAction.HULL_DAMAGE],
  ['- Folgendes System', CombatAction.SYSTEM_DAMAGED],
  ['- Der Schaden zerstört', CombatAction.SYSTEM_DAMAGED],
];

export interface CombatLogEntry {
  action: CombatAction;
  source: 'attacker' | 'defender';
  target?: 'attacker' | 'defender';
  sourceId?: number;
  targetId?: number;
  weapon?: string;
  value?: number;
  remaining?: number;
  detail?: string;
}

export interface CombatRoundResult {
  round: number;
  attackerShields: number;
  defenderShields: number;
  attackerHull: number;
  defenderHull: number;
  log: CombatLogEntry[];
}

export interface CombatResult {
  rounds: CombatRoundResult[];
  winner: 'attacker' | 'defender' | 'draw';
  attackerDestroyed: boolean;
  defenderDestroyed: boolean;
}

export type EnergyFiringMode = 'FOCUS' | 'RANDOM';

export interface BattleParticipant {
  ship: Spacecraft;
  modules: SpacecraftModule[];
  fieldEffects?: FieldEffect[];
  fieldTypeName?: string;
  energyFiringMode?: EnergyFiringMode;
}

/** Energy weapons between fighters: their class damage is tuned against larger ships and would drag duels out. */
const FIGHTER_DUEL_DAMAGE = 2.5;

interface Combatant extends BattleParticipant {
  role: 'attacker' | 'defender';
  shipClass: string;
  shipClassKey?: string;
}

export interface BattleResult {
  rounds: Array<{ round: number; log: CombatLogEntry[] }>;
  winner: 'attacker' | 'defender' | 'draw';
  destroyedShipIds: number[];
  attackerShipIds: number[];
  defenderShipIds: number[];
}

function isActive(combatant: Pick<BattleParticipant, 'ship'>): boolean {
  return (
    combatant.ship.hull > 0 &&
    combatant.ship.status !== SpacecraftStatus.DESTROYED
  );
}

/** STU `getActiveMembers`: alive and not disabled, so it fires and can be targeted. */
function fights(combatant: Pick<BattleParticipant, 'ship'>): boolean {
  return isActive(combatant) && !combatant.ship.disabled;
}

function systemActive(combatant: Pick<BattleParticipant, 'ship'>, key: string): boolean {
  const system = (
    combatant.ship.runtimeSystems as Record<
      string,
      { active?: boolean; integrity?: number }
    > | null
  )?.[key];
  return system?.active === true && (system.integrity ?? 100) > 0;
}

function readyWeapons(
  combatant: Pick<BattleParticipant, 'modules'>,
  category: 'WEAPONS' | 'PROJECTILE',
): SpacecraftModule[] {
  const categories =
    category === 'WEAPONS'
      ? ['WEAPONS', 'ENERGY_WEAPON']
      : ['PROJECTILE', 'TORPEDO_BANK'];
  return combatant.modules.filter(
    (module) =>
      categories.includes(module.category) &&
      module.isActive &&
      module.cooldown === 0 &&
      module.integrity > 0,
  );
}

/** STU `SpacecraftWrapper::canFire`: alive, short range sensors, energy and a ready weapon. */
export function canFire(combatant: Pick<BattleParticipant, 'ship' | 'modules'>): boolean {
  return (
    fights(combatant) &&
    systemActive(combatant, 'SHORT_RANGE_SENSORS') &&
    combatant.ship.energy > 0 &&
    ((systemActive(combatant, 'WEAPONS') &&
      readyWeapons(combatant, 'WEAPONS').length > 0) ||
      (systemActive(combatant, 'TORPEDO_BANK') &&
        readyWeapons(combatant, 'PROJECTILE').length > 0))
  );
}

@Injectable()
export class CombatEngine {
  private readonly damage = new SpacecraftDamage({
    integer: (min, max) => min + Math.floor(this.random.next() * (max - min + 1)),
  });

  constructor(
    private readonly gameData: GameDataService,
    private readonly torpedoService: SpacecraftTorpedoService,
    @Optional() private readonly random: CombatRandom = new CombatRandom(),
    @Optional()
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo?: Repository<ShipClassDef>,
  ) {}

  /** Ship class id -> class for ships without a loaded class relation (one lookup per battle). */
  private async loadCategories(ships: Spacecraft[]): Promise<Map<number, ShipClassDef>> {
    const categories = new Map<number, ShipClassDef>();
    const missing = [
      ...new Set(
        ships.filter((ship) => !ship.shipClass?.category).map((s) => s.shipClassId),
      ),
    ];
    if (!missing.length || !this.shipClassRepo) return categories;
    const classes = await this.shipClassRepo.find({
      where: { id: In(missing) },
    });
    for (const shipClass of classes) categories.set(shipClass.id, shipClass);
    return categories;
  }

  async resolveBattle(
    attackers: BattleParticipant[],
    defenders: BattleParticipant[],
    cause: CombatCause = CombatCause.SHIP_FIGHT,
  ): Promise<BattleResult> {
    const formulas = this.gameData.getCombatFormulas();
    const categories = await this.loadCategories(
      [...attackers, ...defenders].map((p) => p.ship),
    );
    const attackerParty = attackers.map((participant) =>
      this.combatant(participant, 'attacker', categories),
    );
    const defenderParty = defenders.map((participant) =>
      this.combatant(participant, 'defender', categories),
    );
    const log: CombatLogEntry[] = [];
    this.logFieldEffects([...attackerParty, ...defenderParty], log);

    for (const combatant of [...attackerParty, ...defenderParty]) {
      if (!isActive(combatant)) continue;
      combatant.ship.status = SpacecraftStatus.IN_COMBAT;
    }

    const used = new Set<number>();
    const oneWay = isOneWayCombat(cause);
    let firstStrike = true;
    while (true) {
      const unused = (party: Combatant[]) =>
        party.filter(
          (member) => !used.has(member.ship.id) && canFire(member),
        );
      const availableAttackers = unused(attackerParty);
      const availableDefenders = oneWay ? [] : unused(defenderParty);
      // STU has no defender-only opening when the attacking party cannot fire.
      if (firstStrike && availableAttackers.length === 0) break;
      if (availableAttackers.length === 0 && availableDefenders.length === 0)
        break;
      const attackersFire =
        firstStrike ||
        availableDefenders.length === 0 ||
        (availableAttackers.length > 0 && this.random.next() < 0.5);
      const targets = attackersFire ? defenderParty : attackerParty;
      if (!targets.some((member) => fights(member))) break;
      const shooter = this.pick(
        attackersFire ? availableAttackers : availableDefenders,
      );
      used.add(shooter.ship.id);
      firstStrike = false;
      await this.fireWeaponsPhase(shooter, targets, formulas, 'WEAPONS', log);
      await this.fireWeaponsPhase(
        shooter,
        targets,
        formulas,
        'PROJECTILE',
        log,
      );
    }

    const all = [...attackerParty, ...defenderParty];
    for (const combatant of all) {
      this.tickModuleCooldowns(combatant);
      if (!isActive(combatant)) {
        combatant.ship.status = SpacecraftStatus.DESTROYED;
      } else {
        combatant.ship.status = SpacecraftStatus.IDLE;
      }
    }
    const attackerAlive = attackerParty.some((member) => isActive(member));
    const defenderAlive = defenderParty.some((member) => isActive(member));
    const winner =
      attackerAlive && !defenderAlive
        ? 'attacker'
        : defenderAlive && !attackerAlive
          ? 'defender'
          : 'draw';

    return {
      rounds: [{ round: 1, log }],
      winner,
      destroyedShipIds: all
        .filter((member) => !isActive(member))
        .map(({ ship }) => ship.id),
      attackerShipIds: attackerParty.map(({ ship }) => ship.id),
      defenderShipIds: defenderParty.map(({ ship }) => ship.id),
    };
  }

  async resolveCombat(
    attacker: Spacecraft,
    defender: Spacecraft,
    attackerModules: SpacecraftModule[],
    defenderModules: SpacecraftModule[],
  ): Promise<CombatResult> {
    const result = await this.resolveBattle(
      [{ ship: attacker, modules: attackerModules }],
      [{ ship: defender, modules: defenderModules }],
    );
    return {
      rounds: result.rounds.map((round) =>
        this.buildRoundResult(round.round, attacker, defender, round.log),
      ),
      winner: result.winner,
      attackerDestroyed: attacker.hull <= 0,
      defenderDestroyed: defender.hull <= 0,
    };
  }

  private combatant(
    participant: BattleParticipant,
    role: 'attacker' | 'defender',
    categories: Map<number, ShipClassDef>,
  ): Combatant {
    return {
      ...participant,
      role,
      shipClass: this.getShipClass(participant.ship, categories),
      shipClassKey: participant.ship.shipClass?.key ?? categories.get(participant.ship.shipClassId)?.key,
    };
  }

  private pick<T>(members: T[]): T {
    return members.length === 1
      ? members[0]
      : members[Math.floor(this.random.next() * members.length)];
  }

  private async fireWeaponsPhase(
    shooter: Combatant,
    targets: Combatant[],
    formulas: CombatFormulas,
    weaponCategory: 'WEAPONS' | 'PROJECTILE',
    log: CombatLogEntry[],
  ): Promise<void> {
    const systemKey = weaponCategory === 'WEAPONS' ? 'WEAPONS' : 'TORPEDO_BANK';
    const weapons = readyWeapons(shooter, weaponCategory);
    let target: Combatant | undefined;

    for (const weapon of weapons) {
      if (!canFire(shooter) || !systemActive(shooter, systemKey))
        break;
      const activeTargets = targets.filter((member) => fights(member));
      if (activeTargets.length === 0) break;
      if (
        !target ||
        !fights(target) ||
        weaponCategory === 'PROJECTILE' ||
        shooter.energyFiringMode === 'RANDOM'
      ) {
        target = this.pick(activeTargets);
      }
      const weaponDef = this.gameData
        .getAllModules()
        .find((m) => m.name === weapon.moduleType);
      if (!weaponDef) continue;

      const torpedo =
        weaponCategory === 'PROJECTILE'
          ? await this.torpedoService.consumeForAttack(shooter.ship, 1)
          : null;
      if (weaponCategory === 'PROJECTILE' && !torpedo) {
        continue;
      }

      if (weaponCategory === 'WEAPONS') {
        const epsCost =
          (weaponDef.secret as Record<string, number>).epsCost ?? 1;
        if (shooter.ship.energy < epsCost) continue;
        shooter.ship.energy -= epsCost;
      }

      if (torpedo) shooter.ship.energy--; // STU projectile volley costs one EPS.

      const baseDamage =
        torpedo?.baseDamage ??
        (weaponDef.secret as Record<string, number>).baseDamage ??
        10;
      const hitChance = this.calculateHitChance(
        shooter,
        target,
        formulas,
        torpedo,
        weaponDef.secret.fighterHitFactor,
      );

      if (this.random.next() > hitChance) {
        const action =
          weaponCategory === 'WEAPONS'
            ? CombatAction.ENERGY_MISS
            : CombatAction.PROJECTILE_MISS;
        log.push({
          action,
          source: shooter.role,
          target: target.role,
          sourceId: shooter.ship.id,
          targetId: target.ship.id,
          weapon: torpedo?.name ?? weapon.moduleType,
        });
        continue;
      }

      const levelScale = 1 + (weapon.level - 1) * formulas.damage.level_scaling;
      const classModifier = this.getClassModifier(shooter.shipClass, formulas);
      // Torpedo base damage already rises with torpedo size, so a larger ship
      // must not amplify it a second time. Fighters keep their reduction.
      const classDamage = torpedo
        ? Math.min(1, classModifier.damage)
        : classModifier.damage;
      const variance = torpedo
        ? 1 -
          Math.max(0, torpedo.variance) / 100 +
          this.random.next() * (Math.max(0, torpedo.variance) / 100) * 2
        : formulas.damage.variance_min +
          this.random.next() *
            (formulas.damage.variance_max - formulas.damage.variance_min);
      const projectileDamageMultiplier =
        torpedo &&
        typeof weaponDef.secret.projectileDamageMultiplier === 'number'
          ? weaponDef.secret.projectileDamageMultiplier
          : 1;

      let damage = Math.round(
        baseDamage *
          levelScale *
          classDamage *
          variance *
          projectileDamageMultiplier *
          formulas.damage.base_multiplier,
      );
      if (!torpedo) {
        damage = Math.ceil(damage * this.energyWeaponFieldMultiplier(shooter));
      }

      if (!torpedo && shooter.shipClass === 'FIGHTER' && target.shipClass === 'FIGHTER') {
        damage = Math.round(damage * FIGHTER_DUEL_DAMAGE);
      }

      const critChance = torpedo
        ? Math.max(0, torpedo.criticalChance) / 100
        : formulas.damage.crit_chance;
      const isCrit = this.random.next() < critChance;
      // STU writes the critical hit inside the damage lines, before the hull line.
      if (isCrit) damage = Math.round(damage * formulas.damage.crit_multiplier);

      // Energy weapon modifiers affect shields only, not hull overflow.
      let shieldModifier = 100;
      if (
        systemActive(target, 'SHIELDS') &&
        target.ship.shields > 0 &&
        !torpedo
      ) {
        const weaponFamily = weaponDef.secret.weaponFamily as
          | string
          | undefined;
        const shieldFamily = this.getActiveShieldFamily(target);
        if (weaponFamily && shieldFamily) {
          const modifier = this.gameData.getWeaponShieldModifier(
            weaponFamily,
            shieldFamily,
          );
          if (modifier !== 100) {
            shieldModifier = modifier;
            log.push({
              action: CombatAction.WEAPON_SHIELD_MOD,
              source: shooter.role,
              value: modifier,
              detail: `${weaponFamily} vs ${shieldFamily}`,
            });
          }
        }
      }

      const action =
        weaponCategory === 'WEAPONS'
          ? CombatAction.ENERGY_HIT
          : CombatAction.PROJECTILE_HIT;
      log.push({
        action,
        source: shooter.role,
        target: target.role,
        sourceId: shooter.ship.id,
        targetId: target.ship.id,
        weapon: torpedo?.name ?? weapon.moduleType,
        value: damage,
      });

      // STU SpacecraftAttacker::isShieldPenetration: rand(1, 10000) <= launcher value.
      const shieldPenetration =
        !!torpedo &&
        systemActive(target, 'SHIELDS') &&
        target.ship.shields > 0 &&
        Math.floor(this.random.next() * 10000) + 1 <= this.shieldPenetration(shooter, weapon);
      this.applyDamage(target, damage, log, isCrit, torpedo ?? weaponDef.secret, torpedo, shieldModifier, shieldPenetration);

      // Ion weapon system disable
      const isIon = weapon.moduleType.toLowerCase().includes('ion');
      if (isIon && this.random.next() < formulas.ion_effects.disable_chance) {
        this.disableRandomSystem(target, formulas, log);
      }
    }
  }

  private applyDamage(
    target: Combatant,
    damage: number,
    log: CombatLogEntry[],
    isCrit: boolean,
    /** Share of the damage that reaches shields and hull: the torpedo's, or the weapon module's (ion cannon). */
    factors: { shieldDamageFactor?: unknown; hullDamageFactor?: unknown },
    torpedo?: TorpedoTypeDef | null,
    shieldModifier = 100,
    shieldPenetration = false,
  ): void {
    const factor = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? value : 100;
    const shieldDamageFactor =
      (factor(factors.shieldDamageFactor) * shieldModifier) / 100;
    let hullDamageFactor = factor(factors.hullDamageFactor);
    const resistance = torpedo
      ? this.getProjectileResistance(target, torpedo.damageType)
      : null;
    let armor: CombatLogEntry | null = null;
    if (resistance) {
      const { hullDamage } = splitSpacecraftDamage(shieldPenetration ? { shields: 0, runtimeSystems: {} } : target.ship, {
        netDamage: damage,
        shieldDamageFactor,
        hullDamageFactor,
      });
      const absorbed = hullDamage - Math.round(hullDamage * (1 - resistance.percent / 100));
      if (absorbed > 0) {
        hullDamageFactor *= 1 - resistance.percent / 100;
        armor = {
          action: CombatAction.ARMOR_ABSORB,
          source: target.role,
          sourceId: target.ship.id,
          value: absorbed,
          detail: `${resistance.damageType} by ${resistance.moduleType}`,
        };
      }
    }

    const hullBefore = target.ship.hull;
    const info: string[] = [];
    const integrityBefore = Object.fromEntries(
      Object.entries((target.ship.runtimeSystems ?? {}) as Record<string, { integrity?: number }>).map(
        ([key, system]) => [key, system.integrity ?? 100],
      ),
    );
    this.damage.apply(
      target.ship,
      { netDamage: damage, isCrit, shieldDamageFactor, hullDamageFactor, targetSystems: null, shieldPenetration },
      info,
    );
    this.syncDamagedModules(target, integrityBefore);
    const entries = info.map((detail): CombatLogEntry => {
      const action =
        DAMAGE_LINE_ACTIONS.find(([prefix]) => detail.startsWith(prefix))?.[1] ??
        CombatAction.SHIELD_ABSORB;
      return {
        action,
        source: target.role,
        sourceId: target.ship.id,
        detail,
        ...(action === CombatAction.HULL_DAMAGE
          ? { value: hullBefore - target.ship.hull, remaining: target.ship.hull }
          : {}),
      };
    });
    // SWU armor sits between the shield and the hull lines.
    const shieldLines = entries.findIndex(
      (entry) => entry.action !== CombatAction.SHIELD_ABSORB,
    );
    if (armor) entries.splice(shieldLines < 0 ? entries.length : shieldLines, 0, armor);
    log.push(...entries);
  }

  /** STU `ModuleRumpWrapperProjectileWeapon`: launcher module value on base 200; 0 without game data. */
  private shieldPenetration(shooter: Combatant, weapon: SpacecraftModule): number {
    const stats = this.gameData
      .getAllFabricationItems()
      .find((item) => item.moduleType === weapon.moduleType && item.moduleLevel === weapon.level)
      ?.shipyardModuleStats;
    const shipClassModuleLevel = this.gameData.getShipyardRumpStats(
      shooter.shipClassKey ? this.gameData.getShipClassDefByKey(shooter.shipClassKey)?.key : undefined,
    )?.moduleLevel;
    return stats && shipClassModuleLevel != null ? moduleValue(shipClassModuleLevel, stats, 200) : 0;
  }

  /** This hit's runtime system damage carries over to the most intact backing module (repair, stats). */
  private syncDamagedModules(target: Combatant, integrityBefore: Record<string, number>): void {
    const systems = (target.ship.runtimeSystems ?? {}) as Record<string, { integrity?: number }>;
    for (const [key, before] of Object.entries(integrityBefore)) {
      const loss = before - (systems[key]?.integrity ?? 100);
      if (loss <= 0) continue;
      const module = target.modules
        .filter((candidate) => candidate.integrity > 0 && getRuntimeSystemsForModule(candidate).includes(key as SpacecraftRuntimeSystemKey))
        .sort((a, b) => b.integrity - a.integrity || a.id - b.id)[0];
      if (!module) continue;
      module.integrity = Math.max(0, module.integrity - loss);
      if (module.integrity === 0) module.isActive = false;
    }
  }

  private getProjectileResistance(
    target: Combatant,
    damageType: TorpedoDamageType | undefined,
  ): {
    damageType: TorpedoDamageType;
    moduleType: string;
    percent: number;
  } | null {
    if (!damageType) return null;

    let strongest: {
      damageType: TorpedoDamageType;
      moduleType: string;
      percent: number;
    } | null = null;

    for (const module of target.modules) {
      if (
        module.category !== 'HULL' ||
        !module.isActive ||
        module.integrity <= 0
      ) {
        continue;
      }

      const definition = this.gameData
        .getAllModules()
        .find((moduleDef) => moduleDef.name === module.moduleType);
      const resistances = definition?.secret.projectileResistances;
      if (!resistances || typeof resistances !== 'object') continue;

      const percent = (
        resistances as Partial<Record<TorpedoDamageType, unknown>>
      )[damageType];
      if (
        typeof percent !== 'number' ||
        !Number.isFinite(percent) ||
        percent <= 0 ||
        percent > 100
      ) {
        continue;
      }
      if (!strongest || percent > strongest.percent) {
        strongest = { damageType, moduleType: module.moduleType, percent };
      }
    }

    return strongest;
  }

  private calculateHitChance(
    shooter: Combatant,
    target: Combatant,
    formulas: CombatFormulas,
    torpedo?: TorpedoTypeDef | null,
    fighterHitFactor?: unknown,
  ): number {
    const classModShooter = this.getClassModifier(shooter.shipClass, formulas);
    const classModTarget = this.getClassModifier(target.shipClass, formulas);

    const speedDiff = (classModShooter.speed - classModTarget.speed) * 10;
    let hitChance = torpedo
      ? torpedo.hitFactor / 100
      : formulas.hit_chance.base +
        speedDiff * formulas.hit_chance.speed_modifier;

    // STU formula: hitChance * (100 - evadeChance) / 100
    if (shooter.fieldEffects?.includes(FieldEffect.HIT_CHANCE_INTERFERENCE)) {
      hitChance = Math.ceil(hitChance * this.randomPercent(15, 60) * 100) / 100;
    }

    let evadeChance = target.ship.evadeChance ?? 0;
    if (target.fieldEffects?.includes(FieldEffect.EVADE_CHANCE_INTERFERENCE)) {
      const malus = Math.abs(
        Math.trunc((evadeChance / 100) * this.randomPercent(40, 85) * 100),
      );
      evadeChance -= malus;
    }
    hitChance = hitChance * (1 - evadeChance / 100);

    const limited = Math.max(
      formulas.hit_chance.min,
      Math.min(formulas.hit_chance.max, hitChance),
    );
    // Target size: weapons of larger ships are made for large or for small targets. Goes below the usual minimum.
    return typeof fighterHitFactor === 'number' && target.shipClass === 'FIGHTER' && shooter.shipClass !== 'FIGHTER'
      ? Math.min(formulas.hit_chance.max, (limited * fighterHitFactor) / 100)
      : limited;
  }

  private energyWeaponFieldMultiplier(shooter: Combatant): number {
    let multiplier = 1;
    if (shooter.fieldEffects?.includes(FieldEffect.ENERGY_WEAPON_BUFF)) {
      multiplier *= this.randomPercent(115, 170);
    }
    if (shooter.fieldEffects?.includes(FieldEffect.ENERGY_WEAPON_NERF)) {
      multiplier *= this.randomPercent(30, 85);
    }
    return multiplier;
  }

  private randomPercent(min: number, max: number): number {
    return (min + this.random.next() * (max - min)) / 100;
  }

  private logFieldEffects(
    combatants: Combatant[],
    log: CombatLogEntry[],
  ): void {
    const logged = new Set<string>();
    for (const combatant of combatants) {
      for (const effect of combatant.fieldEffects ?? []) {
        if (
          ![
            FieldEffect.HIT_CHANCE_INTERFERENCE,
            FieldEffect.EVADE_CHANCE_INTERFERENCE,
            FieldEffect.ENERGY_WEAPON_BUFF,
            FieldEffect.ENERGY_WEAPON_NERF,
          ].includes(effect) ||
          logged.has(effect)
        ) {
          continue;
        }
        logged.add(effect);
        log.push({
          action: CombatAction.FIELD_EFFECT,
          source: combatant.role,
          sourceId: combatant.ship.id,
          detail: this.fieldEffectMessage(effect, combatant.fieldTypeName),
        });
      }
    }
  }

  private fieldEffectMessage(
    effect: FieldEffect,
    fieldTypeName?: string,
  ): string {
    const field = fieldTypeName ?? 'unbekannten Feldtyp';
    switch (effect) {
      case FieldEffect.HIT_CHANCE_INTERFERENCE:
        return `Beeinträchtigung der Zielerfassung durch ${field}`;
      case FieldEffect.EVADE_CHANCE_INTERFERENCE:
        return `Beeinträchtigung der Ausweichmanöver durch ${field}`;
      case FieldEffect.ENERGY_WEAPON_BUFF:
        return `Verstärkung der Energiewaffen durch ${field}`;
      default:
        return `Abschwächung der Energiewaffen durch ${field}`;
    }
  }

  private disableRandomSystem(
    target: Combatant,
    formulas: CombatFormulas,
    log: CombatLogEntry[],
  ): void {
    const priority = formulas.ion_effects.systems_priority;

    for (const systemCategory of priority) {
      const mod = target.modules.find(
        (m) => m.category === systemCategory && m.isActive && m.cooldown === 0,
      );
      if (mod) {
        mod.isActive = false;
        mod.cooldown = formulas.ion_effects.disable_duration;
        for (const key of getRuntimeSystemsForModule(mod)) {
          const state = target.ship.runtimeSystems?.[key] as
            | { active: boolean }
            | undefined;
          if (
            state &&
            !target.modules.some(
              (module) =>
                getRuntimeSystemsForModule(module).includes(key) &&
                module.isActive &&
                module.integrity > 0,
            )
          ) {
            state.active = false;
          }
        }
        log.push({
          action: CombatAction.SYSTEM_DISABLED,
          source: target.role,
          sourceId: target.ship.id,
          detail: mod.moduleType,
        });
        return;
      }
    }
  }

  private tickModuleCooldowns(combatant: Combatant): void {
    for (const mod of combatant.modules) {
      if (mod.cooldown > 0) {
        mod.cooldown--;
        if (mod.cooldown === 0 && mod.integrity > 0) {
          mod.isActive = true;
        }
      }
    }
  }

  private getClassModifier(
    shipClass: string,
    formulas: CombatFormulas,
  ): { damage: number; speed: number; hull: number; evasion: number } {
    return (
      formulas.ship_class_modifiers[shipClass] || {
        damage: 1,
        speed: 1,
        hull: 1,
        evasion: 1,
      }
    );
  }

  private getActiveShieldFamily(target: Combatant): string | undefined {
    const allModuleDefs = this.gameData.getAllModules();
    for (const mod of target.modules) {
      if (mod.category !== 'SHIELDS' || !mod.isActive || mod.integrity <= 0) {
        continue;
      }
      const def = allModuleDefs.find(
        (d: ModuleDef) => d.name === mod.moduleType,
      );
      const family = def?.secret?.shieldFamily;
      if (typeof family === 'string') return family;
    }
    return undefined;
  }

  /** Combat class of a ship: the category of its hull class (unknown hulls fight as corvettes). */
  private getShipClass(
    ship: Spacecraft,
    categories: Map<number, ShipClassDef>,
  ): string {
    return (
      ship.shipClass?.category ??
      categories.get(ship.shipClassId)?.category ??
      'CORVETTE'
    );
  }

  private buildRoundResult(
    round: number,
    attacker: Spacecraft,
    defender: Spacecraft,
    log: CombatLogEntry[],
  ): CombatRoundResult {
    return {
      round,
      attackerShields: Math.max(0, attacker.shields),
      defenderShields: Math.max(0, defender.shields),
      attackerHull: Math.max(0, attacker.hull),
      defenderHull: Math.max(0, defender.hull),
      log,
    };
  }
}
