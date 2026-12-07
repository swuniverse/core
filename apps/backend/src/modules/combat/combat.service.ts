import { isRpgHidden } from '../spacecraft/rpg-visibility';
import type { CombatReportLineDto, SpacecraftRuntimeSystemsDto } from '@swuniverse/shared';
import { canDetectCloakedTarget } from '../spacecraft/spacecraft-tachyon-scan';
import { isCloaked } from '../spacecraft/spacecraft-cloak';
import { initializeSpacecraftRuntimeSystems } from '../spacecraft/spacecraft-runtime-state.service';
import { InteractionContextService } from '../spacecraft/interaction-context.service';
import { SpacecraftTrackerService } from '../spacecraft/spacecraft-tracker.service';
import {
  checkInteraction,
  InteractionRule,
} from '../spacecraft/interaction-policy';
import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  Spacecraft,
  SpacecraftStatus,
  SpacecraftOperatingMode,
  SpacecraftKind,
} from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { SpacecraftTorpedoStorage } from '../spacecraft/entities/spacecraft-torpedo-storage.entity';
import { SpacecraftDamage, type DamageRandom } from '../spacecraft/spacecraft-damage';
import { canFire, type CombatResult, type CombatRoundResult } from './combat.engine';
import { BattleResolverService } from './battle-resolver.service';
import { GameEventService } from '../events/game-event.service';
import { attackedParty, attackingParty } from './battle-parties';
import { SpacecraftCrewService } from '../spacecraft/spacecraft-crew.service';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyStats } from '../colony/entities/colony-stats.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { ColonyDefenseService } from '../colony/colony-defense.service';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import {
  ColonyDamageService,
  DamagedColonyFieldResult,
} from '../colony/colony-damage.service';
import {
  ColonyEventSeverity,
  ColonyEventType,
} from '../messaging/colony-event.types';
import {
  deductColonyEnergy,
  getColonyChangeable,
} from '../colony/colony-stats.service';
import { assertSpacecraftNotInStandby } from '../spacecraft/spacecraft-mode.util';
import { SpacecraftDestructionService } from '../spacecraft/spacecraft-destruction.service';
import { ShipHangarService } from '../spacecraft/ship-hangar.service';
import { CombatReportFormatter } from './combat-report.formatter';
import {
  COMBATS_EVENT,
  DESTROYED_SHIPS_EVENT,
} from '../statistics/statistic-events';
import { StatisticsService } from '../statistics/statistics.service';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { spacecraftMessageTarget } from '../spacecraft/spacecraft-status.util';
import { fightLogFor, fightLogRecipients } from './fight-log-messages';
import { COLONY_DEFENSE_DESCRIPTION, sendAttackCycleMessages } from './attack-cycle-messages';
import { CombatCause } from './combat-cause';
import {
  ColonyOrbitAssignment,
  ColonyOrbitAssignmentMode,
} from '../colony/entities/colony-orbit-assignment.entity';
import {
  matchesColonyOrbit,
  sameSpacecraftLocation,
  spacecraftSectorString,
} from '../spacecraft/spacecraft-field';
import { ForeignCrewExperience } from '../spacecraft/foreign-crew-experience';
import { CrewEnhancementEvent } from '../spacecraft/crew-expertise';

@Injectable()
export class CombatService {
  constructor(
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(SpacecraftModule)
    private readonly moduleRepo: Repository<SpacecraftModule>,
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyStats)
    private readonly colonyStatsRepo: Repository<ColonyStats>,
    @InjectRepository(ColonyField)
    private readonly colonyFieldRepo: Repository<ColonyField>,
    private readonly spacecraftCrewService: SpacecraftCrewService,
    private readonly colonyDefenseService: ColonyDefenseService,
    private readonly gameData: GameDataService,
    private readonly colonyEventService: ColonyEventService,
    private readonly colonyDamageService: ColonyDamageService,
    private readonly destructionService: SpacecraftDestructionService,
    private readonly statisticsService: StatisticsService,
    private readonly interactionContext: InteractionContextService,
    private readonly battleResolver: BattleResolverService,
    private readonly trackerService: SpacecraftTrackerService,
    private readonly gameEvents: GameEventService,
    private readonly messaging: MessagingService,
    @InjectRepository(ColonyOrbitAssignment)
    private readonly orbitAssignmentRepo: Repository<ColonyOrbitAssignment>,
    @Optional() private readonly hangar?: ShipHangarService,
    @Optional() private readonly random: DamageRandom = {
      integer: (min, max) => min + Math.floor(Math.random() * (max - min + 1)),
    },
    @Optional() private readonly foreignCrewExperience?: ForeignCrewExperience,
  ) {}

  private readonly phalanxDamage = new SpacecraftDamage({
    integer: (min, max) => this.random.integer(min, max),
  });

  async attackTracked(
    attackerId: number,
    targetId: number,
    userId: number,
  ): Promise<ReturnType<CombatReportFormatter['formatBattle']>> {
    const attacker = await this.shipRepo.findOne({
      where: { id: attackerId, userId },
      relations: this.combatLocationRelations,
    });
    if (!attacker || isRpgHidden(attacker)) throw new NotFoundException('Angreifendes Schiff nicht gefunden');
    this.trackerService.assertTrackedTarget(attacker, targetId);
    return this.attack(attackerId, targetId, userId);
  }

  private privateShipAttackListeners: Array<(info: { attackerUserId: number; defenderId: number }) => Promise<void>> = [];

  /** Wird bei einem gezielten Angriff eines Spielers auf sein eigenes privates Schiff aufgerufen. */
  registerPrivateShipAttackListener(listener: (info: { attackerUserId: number; defenderId: number }) => Promise<void>): void {
    this.privateShipAttackListeners.push(listener);
  }

  async attack(
    attackerId: number,
    targetId: number,
    userId: number,
  ): Promise<ReturnType<CombatReportFormatter['formatBattle']>> {
    const attacker = await this.shipRepo.findOne({
      where: { id: attackerId, userId },
      relations: this.combatLocationRelations,
    });
    if (!attacker || isRpgHidden(attacker)) throw new NotFoundException('Angreifendes Schiff nicht gefunden');
    assertSpacecraftNotInStandby(attacker, 'einem Angriff');
    if (attacker.carriedById != null) throw new BadRequestException('Ein Schiff im Hangar kann nicht angreifen');
    if (attacker.disabled) throw new BadRequestException('Das Schiff ist kampfunfähig');

    const defender = await this.shipRepo.findOne({
      where: { id: targetId },
      relations: this.combatLocationRelations,
    });
    if (!defender || isRpgHidden(defender)) throw new NotFoundException('Ziel nicht gefunden');

    if (attacker.id === defender.id) {
      throw new BadRequestException('Eigene Schiffe können nicht angegriffen werden');
    }
    if (attacker.status !== SpacecraftStatus.IDLE) {
      throw new BadRequestException('Das Schiff muss untätig sein, um einen Kampf zu beginnen');
    }
    initializeSpacecraftRuntimeSystems(attacker);
    const context = await this.interactionContext.load(attacker.id, defender.id, [
      'targetOnVacation',
      'sourceCloaked',
      'targetCloaked',
    ]);
    const vacation = checkInteraction(
      {
        ...context,
        targetCloakDetected: canDetectCloakedTarget(attacker, defender),
      },
      [
        InteractionRule.SOURCE_UNCLOAKED,
        InteractionRule.TARGET_DETECTED,
        InteractionRule.TARGET_VACATION,
      ],
    );
    if (!vacation.allowed) throw new BadRequestException(vacation.reason);
    if (defender.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Ziel ist bereits zerstört');
    }
    if (!(await this.spacecraftCrewService.hasEnoughCrew(attacker))) {
      throw new BadRequestException('Nicht genügend Crew');
    }

    if (!sameSpacecraftLocation(attacker, defender)) {
      throw new BadRequestException('Das Ziel muss sich auf demselben Feld befinden');
    }

    // Ein gezielter Angriff auf ein privates Schiff des eigenen Spielers (Hutten-Auftrag, z. B. Geleitschutz).
    if (defender.privateToUserId != null && defender.privateToUserId === userId)
      for (const listener of this.privateShipAttackListeners) await listener({ attackerUserId: userId, defenderId: defender.id });
    // TODO(server-fehler): Ein zweiter Angriff direkt nach dem Abschuss desselben Ziels (zwei Anfragen kurz
    // hintereinander) endet in einem 500: "insert or update on table spacecraft_modules violates foreign key
    // constraint FK_spacecraft_modules_spacecraft". Das Ziel wird während des Kampfs zerstört und gelöscht, der
    // Kampf speichert danach noch dessen Module. Tritt auch im Alarm-Kampf einer Ankunft auf
    // (AlertReactionService → BattleResolverService.resolveVisible), wenn dort ein Schiff zerstört wird: die Bewegung
    // endet mit einem 500, der Zustand bleibt aber gespeichert. Gefunden beim Test der Hutten-Aufträge "Stelle den
    // Piraten" und "Sabotage", nicht Teil dieses Features. Prüfen: Ziel nach dem Laden erneut sperren/prüfen, Module nur speichern, solange
    // das Schiff existiert.
    const nearby = await this.shipRepo.find({
      where: { locationId: attacker.locationId, carriedById: IsNull() },
      relations: this.combatLocationRelations,
    });
    const operational = (ship: Spacecraft) =>
      !isRpgHidden(ship) &&
      !ship.disabled &&
      ship.status === SpacecraftStatus.IDLE &&
      ship.operatingMode !== SpacecraftOperatingMode.STANDBY;
    // Hangar: carriers launch their ships (largest first, while energy and hypermatter last). Ships that carry
    // ships themselves launch those in a second pass from their own resources, like a second battle round.
    if (this.hangar) {
      for (let pass = 0; pass < 2; pass++) {
        const carriers = nearby.filter(operational);
        const launched: number[] = [];
        for (const carrier of carriers) {
          const ships = await this.hangar.launchForCombat(this.shipRepo.manager, carrier);
          launched.push(...ships.map((ship) => ship.id));
        }
        if (!launched.length) break;
        nearby.push(
          ...(await this.shipRepo.find({ where: { id: In(launched) }, relations: this.combatLocationRelations })),
        );
      }
    }
    const fight = nearby.filter(operational);
    const attackers = attackingParty(attacker, attacker.fleet?.leaderId, fight);
    const defenders = attackedParty(defender, fight);

    // The target becomes visible when the accepted attack starts, before the
    // engine runs. Update the party instance; the resolver persists survivors.
    if (isCloaked(defender)) {
      if (!canDetectCloakedTarget(attacker, defender)) {
        throw new BadRequestException('Das Ziel ist nicht erreichbar');
      }
      for (const target of defenders.filter((ship) => ship.id === defender.id)) {
        const systems = target.runtimeSystems as SpacecraftRuntimeSystemsDto;
        if (systems.CLOAK) systems.CLOAK.active = false;
      }
    }

    const report = await this.battleResolver.resolve({
      attackers,
      defenders,
      initiatorShipId: attacker.id,
      targetShipId: defender.id,
      attackerUserId: attacker.userId,
      defenderUserId: defender.userId,
    });
    await this.informDefenders(attacker, defender, [...attackers, ...defenders], report);
    return report;
  }

  /**
   * STU `SpacecraftAttackCore::sendPms`: every player that was shot at gets the
   * lines they fired or took, sent in the attacker's name.
   */
  private async informDefenders(
    attacker: Spacecraft,
    target: Spacecraft,
    participants: Spacecraft[],
    report: Awaited<ReturnType<BattleResolverService['resolve']>>,
  ): Promise<void> {
    const owners = new Map(participants.map((ship) => [ship.id, ship.userId]));
    const header = `Kampf in Sektor ${spacecraftSectorString(attacker)}\n\n`;
    const folder = target.kind === SpacecraftKind.STATION ? MessageFolder.STATION : MessageFolder.SHIP;
    const destroyed = new Set(report.outcome.destroyedShipIds);
    for (const userId of fightLogRecipients(report, owners)) {
      if (userId === attacker.userId) continue;
      // SWU keeps the "ansehen" link to the recipient's attacked ship.
      const ship = userId === target.userId ? target : participants.find((candidate) => candidate.userId === userId);
      await this.messaging.sendFromPlayer(
        attacker.userId,
        userId,
        header + fightLogFor(report, owners, userId),
        folder,
        ship && !destroyed.has(ship.id) ? spacecraftMessageTarget(ship) : undefined,
      );
    }
  }

  async attackColony(
    attackerId: number,
    colonyId: number,
    fieldIndex: number,
    userId: number,
  ): Promise<
    Omit<CombatResult, 'rounds'> & {
      rounds: Array<CombatRoundResult & { number: number; lines: CombatReportLineDto[] }>;
      defenderType: 'COLONY';
      colonyShields: number;
      damagedFields: DamagedColonyFieldResult[];
      /** STU fleet attack: only "Angriff durchgeführt", the log goes to the messages. */
      summary?: string;
    }
  > {
    const attacker = await this.shipRepo.findOne({
      where: { id: attackerId, userId },
      relations: this.combatLocationRelations,
    });
    if (!attacker || isRpgHidden(attacker)) throw new NotFoundException('Angreifendes Schiff nicht gefunden');
    assertSpacecraftNotInStandby(attacker, 'einem Angriff');
    if (attacker.disabled) throw new BadRequestException('Das Schiff ist kampfunfähig');
    const colony = await this.colonyRepo.findOne({
      where: { id: colonyId },
      relations: ['fields', 'stats', 'changeable', 'systemField'],
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    if (colony.userId == null || colony.isAbandoned) {
      throw new BadRequestException('Verlassene Kolonien können nicht angegriffen werden');
    }
    if (colony.userId === attacker.userId) {
      throw new BadRequestException('Die eigene Kolonie kann nicht angegriffen werden');
    }
    const vacation = checkInteraction(
      await this.interactionContext.load(attacker.id, attacker.id, [
        'targetOnVacation',
      ], colony.userId),
      [InteractionRule.TARGET_VACATION],
    );
    if (!vacation.allowed) throw new BadRequestException(vacation.reason);
    if (attacker.status !== SpacecraftStatus.IDLE) {
      throw new BadRequestException('Das Schiff muss untätig sein, um einen Kampf zu beginnen');
    }
    if (!(await this.spacecraftCrewService.hasEnoughCrew(attacker))) {
      throw new BadRequestException('Nicht genügend Crew');
    }
    if (!matchesColonyOrbit(attacker, colony)) {
      throw new BadRequestException('Die Kolonie muss sich im selben Orbit befinden');
    }
    if (!colony.stats) throw new BadRequestException('Koloniewerte fehlen');
    const targetField = (colony.fields ?? []).find(
      (field) => field.fieldIndex === fieldIndex,
    );
    if (!targetField) throw new BadRequestException('Gewähltes Feld nicht gefunden');
    if (!targetField.buildingId || targetField.isBuilding) {
      throw new BadRequestException('Auf dem gewählten Feld steht kein fertiges Gebäude');
    }
    if (targetField.layer === 'UNDERGROUND') {
      throw new BadRequestException('Untergrundfelder können nicht angegriffen werden');
    }

    const nearby = (
      await this.shipRepo.find({
        where: { locationId: attacker.locationId, carriedById: IsNull() },
        relations: this.combatLocationRelations,
      })
    ).filter(
      (ship) =>
        !isRpgHidden(ship) &&
        !ship.disabled &&
        ship.status === SpacecraftStatus.IDLE &&
        ship.operatingMode !== SpacecraftOperatingMode.STANDBY,
    );
    // STU `AttackBuilding`: the fleet behind its leader attacks, cloaked members stay out.
    const party = attackingParty(
      attacker,
      attacker.fleet?.leaderId,
      nearby.filter((ship) => !isCloaked(ship)),
    );
    const initiator = party[0];
    const isFleetAttack = party.length > 1;
    const alive = () => party.filter((ship) => ship.status !== SpacecraftStatus.DESTROYED);
    // STU `getActiveMembers`: disabled RPG ships neither fire nor get shot.
    const fights = (ship: Spacecraft) => ship.hull > 0 && !ship.disabled;
    const lines: string[] = [];
    const sector = spacecraftSectorString(initiator);

    // STU `AttackBuilding` DEFENDING FLEETS: each defending fleet fights the attackers first.
    const orders = await this.orbitAssignmentRepo.find({
      where: { colonyId: colony.id, mode: ColonyOrbitAssignmentMode.DEFEND },
    });
    for (const order of orders) {
      const incoming = alive();
      if (!incoming.length) break;
      const lead = nearby.find((ship) => ship.id === order.spacecraftId);
      const defenders = nearby.filter(
        (ship) =>
          ship.fleetId === order.fleetId &&
          ship.userId !== initiator.userId &&
          ship.status !== SpacecraftStatus.DESTROYED &&
          !isCloaked(ship),
      );
      if (!lead || !defenders.length) continue;
      const report = await this.battleResolver.resolve({
        attackers: defenders,
        defenders: incoming,
        initiatorShipId: lead.id,
        targetShipId: initiator.id,
        attackerUserId: lead.userId,
        defenderUserId: initiator.userId,
        cause: CombatCause.COLONY_DEFENSE,
      });
      const destroyed = new Set(report.outcome.destroyedShipIds);
      for (const ship of [...defenders, ...incoming]) {
        if (destroyed.has(ship.id)) ship.status = SpacecraftStatus.DESTROYED;
      }
      await sendAttackCycleMessages(this.messaging, {
        description: COLONY_DEFENSE_DESCRIPTION,
        alerted: lead,
        incomingUserId: initiator.userId,
        sector,
        participants: [...defenders, ...incoming],
        report,
      });
      if (!destroyed.has(initiator.id)) {
        const field = initiator.location?.systemField;
        lines.push(`${COLONY_DEFENSE_DESCRIPTION} fremder Schiffe auf Feld ${field?.sx}|${field?.sy}, Angriff durchgeführt`);
      }
      lines.push(...report.rounds.flatMap((round) => round.lines.map((line) => line.text)));
    }
    const fighting = alive();

    const functionIds = this.getActiveColonyFunctionIds(colony);
    const maxShields =
      this.colonyDefenseService.calculateMaxShieldsByFunctions(functionIds);
    this.colonyDefenseService.syncShieldCapacity(colony, maxShields);
    const changeable = getColonyChangeable(colony);
    const log: Array<{ action: any; source: 'defender' | 'attacker'; value: number }> = [];

    // STU ORBITAL DEFENSE: each active phalanx fires once at a random ship before the attackers shoot.
    const phalanxHit = (weapon: string, damage: number, factors: { shieldDamageFactor: number; hullDamageFactor: number }) => {
      const targets = fighting.filter(fights);
      const target = targets[this.random.integer(0, targets.length - 1)];
      lines.push(`${weapon} auf die ${target.name}`);
      this.phalanxDamage.apply(target, { netDamage: damage, isCrit: false, targetSystems: null, ...factors }, lines);
    };
    const defeated = () => !fighting.some(fights);
    const { phalanx } = this.colonyDefenseService.constants;
    for (let shot = this.colonyDefenseService.energyPhalanxCount(functionIds); shot > 0; shot--) {
      if (defeated() || changeable.energy < phalanx.energy.energyCost) break;
      deductColonyEnergy(colony, phalanx.energy.energyCost);
      // STU `EnergyPhalanx`: shield damage factor 200, hull damage factor 100.
      phalanxHit('Die Orbitale Ionenkanonen-Batterie feuert', phalanx.energy.damage, { shieldDamageFactor: 200, hullDamageFactor: 100 });
      log.push({ action: 'ENERGY_PHALANX_HIT', source: 'defender', value: phalanx.energy.damage });
    }

    const torpedoType = colony.stats.torpedoTypeId
      ? this.gameData.getTorpedoType(colony.stats.torpedoTypeId)
      : null;
    for (let shot = this.colonyDefenseService.particlePhalanxCount(functionIds); shot > 0; shot--) {
      if (defeated() || !torpedoType || changeable.energy < phalanx.particle.energyCost) break;
      if (!(await this.colonyDefenseService.consumeParticlePhalanxTorpedo(colony))) break;
      deductColonyEnergy(colony, phalanx.particle.energyCost);
      phalanxHit(`Das Orbitale Torpedogeschütz feuert einen ${torpedoType.name}`, torpedoType.baseDamage, {
        shieldDamageFactor: torpedoType.shieldDamageFactor ?? 100,
        hullDamageFactor: torpedoType.hullDamageFactor ?? 100,
      });
      log.push({ action: 'PARTICLE_PHALANX_HIT', source: 'defender', value: torpedoType.baseDamage });
    }

    // STU OFFENSE OF ATTACKING SHIPS: one after another until the building falls.
    const building =
      this.gameData.getBuilding(targetField.buildingId)?.name ??
      `#${targetField.buildingId}`;
    const damagedFields: DamagedColonyFieldResult[] = [];
    let absorbed = 0;
    let remainingDamage = 0;
    const fired: Spacecraft[] = [];
    for (const ship of fighting.filter(fights)) {
      const modules = await this.moduleRepo.find({
        where: { spacecraftId: ship.id },
      });
      // STU `getActiveMembers(true, true)`: fleet members fire only when ready and manned; the initiator passed the action checks.
      if (ship !== initiator && !(canFire({ ship, modules }) && (await this.spacecraftCrewService.hasEnoughCrew(ship)))) continue;
      let outgoingDamage = this.calculateShipAttackDamage(modules);
      const hasProjectileAttack = modules.some(
        (module) =>
          module.isActive !== false &&
          module.integrity > 0 &&
          module.category === 'PROJECTILE',
      );
      if (
        hasProjectileAttack &&
        this.colonyDefenseService.hasAntiParticle(functionIds)
      ) {
        outgoingDamage = Math.ceil(
          (outgoingDamage *
            (100 -
              this.colonyDefenseService.constants.phalanx.antiParticle
                .incomingProjectileReductionPercent)) /
            100,
        );
      }
      lines.push(`Die ${ship.name} ${await this.buildingFireVerb(ship, modules)} auf das Gebäude ${building} auf Feld ${targetField.fieldIndex}`);
      fired.push(ship);
      const shieldsBefore = colony.stats.shields ?? 0;
      const shotAbsorbed = Math.min(shieldsBefore, outgoingDamage);
      colony.stats.shields = shieldsBefore - shotAbsorbed;
      if (shotAbsorbed > 0) {
        lines.push(
          ...(colony.stats.shields > 0
            ? [`- Schildschaden: ${shotAbsorbed} - Status: ${colony.stats.shields}`]
            : [`- Schildschaden: ${shotAbsorbed}`, '-- Schilde brechen zusammen!']),
        );
      }
      absorbed += shotAbsorbed;
      const shotRemaining = outgoingDamage - shotAbsorbed;
      remainingDamage += shotRemaining;
      if (shotRemaining <= 0) continue;
      const damaged = this.colonyDamageService.damageField(
        targetField,
        Math.max(1, Math.ceil(shotRemaining / 10)),
      );
      damagedFields.push(damaged);
      if (damaged.status === 'DESTROYED') {
        lines.push(`- Gebäudeschaden: ${damaged.damage}`, '-- Das Gebäude wurde zerstört!');
        await this.gameEvents.recordColony(
          `Das Gebäude ${building} auf Kolonie ${colony.name} wurde von der ${ship.name} zerstört`,
          colony,
        );
        break;
      }
      lines.push(`- Gebäudeschaden: ${damaged.damage} - Status: ${damaged.integrityAfter}`);
    }
    log.unshift({ action: 'COLONY_SHIELD_ABSORB', source: 'defender', value: absorbed });

    let colonyKills = 0;
    for (const ship of fighting) {
      if (ship.hull > 0) {
        await this.destructionService.saveCombatSurvivor(ship);
        continue;
      }
      ship.status = SpacecraftStatus.DESTROYED;
      colonyKills += 1;
      await this.destructionService.destroyFromCombat(ship.id, {
        userId: colony.userId,
        name: colony.name,
      });
    }
    if (damagedFields.length) await this.colonyFieldRepo.save(targetField);
    await this.colonyStatsRepo.save(colony.stats);
    await this.colonyRepo.save(colony);
    // STU AttackBuilding: every attacker that fired; a destroyed one's crew has already left for a pod.
    for (const ship of fired.filter((candidate) => candidate.hull > 0)) {
      await this.foreignCrewExperience
        ?.grant(ship, colony.userId, CrewEnhancementEvent.ATTACK_FOREIGN_COLONY)
        .catch((error: unknown) => new Logger(CombatService.name).error('Crew experience for colony attack failed', error));
    }

    const attackerDestroyed = initiator.status === SpacecraftStatus.DESTROYED;
    // STU `AttackBuilding`: the log goes to the colony owner in the attacker's name.
    await this.messaging.sendFromPlayer(
      initiator.userId,
      colony.userId,
      `Kampf in Sektor ${sector}, Kolonie ${colony.name}\n${lines.join('\n')}`,
      MessageFolder.COLONY,
    );
    // Separate colony event feed; kept next to the STU message.
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId: colony.userId,
      type: ColonyEventType.COLONY_ATTACKED,
      severity: attackerDestroyed
        ? ColonyEventSeverity.WARNING
        : ColonyEventSeverity.CRITICAL,
      message: `Die Kolonie wurde von der ${initiator.name} angegriffen.`,
      payload: {
        attackerId: initiator.id,
        absorbed,
        remainingDamage,
        damagedFields,
        colonyShields: colony.stats.shields,
        log,
      },
    });

    await this.countCombat(colonyKills);

    return {
      defenderType: 'COLONY' as const,
      colonyShields: colony.stats.shields ?? 0,
      damagedFields,
      ...(isFleetAttack && !attackerDestroyed ? { summary: 'Angriff durchgeführt' } : {}),
      rounds: [
        {
          round: 1,
          number: 1,
          attackerShields: initiator.shields,
          defenderShields: colony.stats.shields ?? 0,
          attackerHull: initiator.hull,
          defenderHull: 0,
          log,
          lines: lines.map((text) => ({ kind: 'COLONY', text, emphasis: 'neutral' })),
        },
      ],
      winner: attackerDestroyed ? ('defender' as const) : ('attacker' as const),
      attackerDestroyed,
      defenderDestroyed: false,
    };
  }

  private readonly combatLocationRelations = [
    'modules',
    'user',
    'fleet',
    'location',
    'location.galaxyField',
    'location.galaxyField.fieldType',
    'location.systemField',
    'location.systemField.fieldType',
    'location.systemField.starSystem',
  ];

  /** Zählt ein abgeschlossenes Gefecht und die darin zerstörten Schiffe. */
  private async countCombat(destroyedShips: number): Promise<void> {
    await this.statisticsService.countEvent(COMBATS_EVENT);
    if (destroyedShips > 0) {
      await this.statisticsService.countEvent(
        DESTROYED_SHIPS_EVENT,
        destroyedShips,
      );
    }
  }

  private getActiveColonyFunctionIds(colony: Colony): number[] {
    return (colony.fields ?? [])
      .filter(
        (field) => field.buildingId && !field.isBuilding && field.isActive,
      )
      .flatMap((field) =>
        this.gameData.getBuildingFunctions(field.buildingId!),
      );
  }

  /** STU `fireAtBuilding`: the active energy weapon, else the loaded torpedo names the shot. */
  private async buildingFireVerb(ship: Spacecraft, modules: SpacecraftModule[]): Promise<string> {
    const ready = (category: string) =>
      modules.find((module) => module.isActive !== false && module.integrity > 0 && module.category === category);
    const energy = ready('WEAPONS');
    if (energy?.moduleType) return `feuert mit einem ${energy.moduleType}`;
    if (!ready('PROJECTILE')) return 'feuert';
    const storage = await this.moduleRepo.manager.findOneBy(SpacecraftTorpedoStorage, { spacecraftId: ship.id, isActive: true });
    const torpedo = storage ? this.gameData.getTorpedoType(storage.torpedoTypeId) : null;
    return torpedo ? `feuert einen ${torpedo.name}` : 'feuert';
  }

  private calculateShipAttackDamage(modules: SpacecraftModule[]): number {
    const activeWeapons = modules.filter(
      (module) =>
        module.isActive !== false &&
        module.integrity > 0 &&
        ['WEAPONS', 'PROJECTILE'].includes(module.category),
    );
    if (activeWeapons.length === 0) return 50;
    return activeWeapons.reduce(
      (sum, module) => sum + 100 * Math.max(1, module.level),
      0,
    );
  }
}
