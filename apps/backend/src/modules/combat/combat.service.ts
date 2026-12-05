import { isRpgHidden } from '../spacecraft/rpg-visibility';
import type { SpacecraftRuntimeSystemsDto } from '@swuniverse/shared';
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
import { CombatResult } from './combat.engine';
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
import {
  matchesColonyOrbit,
  sameSpacecraftLocation,
} from '../spacecraft/spacecraft-field';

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
    @Optional() private readonly hangar?: ShipHangarService,
  ) {}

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
    await this.informDefenders(attacker, defender, defenders, report);
    return report;
  }

  /** STU `SpacecraftAttackCore::sendPms`: attacked players get the fight log. */
  private async informDefenders(
    attacker: Spacecraft,
    target: Spacecraft,
    defenders: Spacecraft[],
    report: Awaited<ReturnType<BattleResolverService['resolve']>>,
  ): Promise<void> {
    const { galaxyField, systemField } = target.location ?? {};
    const sector = galaxyField
      ? `${galaxyField.cx}|${galaxyField.cy}`
      : systemField
        ? `${systemField.sx}|${systemField.sy}`
        : '?';
    const log = report.rounds.flatMap((round) => round.lines.map((line) => line.text)).join('\n');
    const destroyed = new Set(report.outcome.destroyedShipIds);
    const userIds = new Set(defenders.map((ship) => ship.userId).filter((id) => id !== attacker.userId));
    for (const userId of userIds) {
      const ship = userId === target.userId ? target : defenders.find((candidate) => candidate.userId === userId)!;
      await this.messaging.sendSystem(
        userId,
        `Kampf in Sektor ${sector}\n${log}`,
        undefined,
        ship.kind === SpacecraftKind.STATION ? MessageFolder.STATION : MessageFolder.SHIP,
        destroyed.has(ship.id) ? undefined : spacecraftMessageTarget(ship),
      );
    }
  }

  async attackColony(
    attackerId: number,
    colonyId: number,
    fieldIndex: number,
    userId: number,
  ): Promise<
    CombatResult & {
      defenderType: 'COLONY';
      colonyShields: number;
      damagedFields: DamagedColonyFieldResult[];
    }
  > {
    const attacker = await this.shipRepo.findOne({
      where: { id: attackerId, userId },
      relations: ['location', 'location.systemField'],
    });
    if (!attacker || isRpgHidden(attacker)) throw new NotFoundException('Angreifendes Schiff nicht gefunden');
    assertSpacecraftNotInStandby(attacker, 'einem Angriff');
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

    const functionIds = this.getActiveColonyFunctionIds(colony);
    const maxShields =
      this.colonyDefenseService.calculateMaxShieldsByFunctions(functionIds);
    this.colonyDefenseService.syncShieldCapacity(colony, maxShields);
    const changeable = getColonyChangeable(colony);

    const attackerModules = await this.moduleRepo.find({
      where: { spacecraftId: attacker.id },
    });
    let outgoingDamage = this.calculateShipAttackDamage(attackerModules);
    const hasProjectileAttack = attackerModules.some(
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
    const shieldsBefore = colony.stats.shields ?? 0;
    const absorbed = Math.min(shieldsBefore, outgoingDamage);
    colony.stats.shields = Math.max(0, shieldsBefore - outgoingDamage);
    const remainingDamage = Math.max(0, outgoingDamage - absorbed);
    const damagedFields =
      remainingDamage > 0
        ? [
            this.colonyDamageService.damageField(
              targetField,
              Math.max(1, Math.ceil(remainingDamage / 10)),
            ),
          ]
        : [];
    const log = [
      {
        action: 'COLONY_SHIELD_ABSORB' as any,
        source: 'defender' as const,
        value: absorbed,
      },
    ];

    if (
      this.colonyDefenseService.hasEnergyPhalanx(functionIds) &&
      changeable.energy >=
        this.colonyDefenseService.constants.phalanx.energy.energyCost
    ) {
      deductColonyEnergy(
        colony,
        this.colonyDefenseService.constants.phalanx.energy.energyCost,
      );
      attacker.hull = Math.max(
        0,
        attacker.hull -
          this.colonyDefenseService.constants.phalanx.energy.damage,
      );
      log.push({
        action: 'ENERGY_PHALANX_HIT' as any,
        source: 'defender' as const,
        value: this.colonyDefenseService.constants.phalanx.energy.damage,
      });
    }

    if (this.colonyDefenseService.hasParticlePhalanx(functionIds)) {
      const torpedoType = colony.stats.torpedoTypeId
        ? this.gameData.getTorpedoType(colony.stats.torpedoTypeId)
        : null;
      const consumed =
        await this.colonyDefenseService.consumeParticlePhalanxTorpedo(colony);
      if (
        torpedoType &&
        consumed &&
        changeable.energy >=
          this.colonyDefenseService.constants.phalanx.particle.energyCost
      ) {
        deductColonyEnergy(
          colony,
          this.colonyDefenseService.constants.phalanx.particle.energyCost,
        );
        const damage = torpedoType.baseDamage;
        attacker.hull = Math.max(0, attacker.hull - damage);
        log.push({
          action: 'PARTICLE_PHALANX_HIT' as any,
          source: 'defender' as const,
          value: damage,
        });
      }
    }

    attacker.status =
      attacker.hull <= 0 ? SpacecraftStatus.DESTROYED : SpacecraftStatus.IDLE;
    if (attacker.hull <= 0) {
      await this.destructionService.destroyFromCombat(
        attacker.id,
        colony.userId,
      );
    } else {
      await this.destructionService.saveCombatSurvivor(attacker);
    }
    for (const damagedField of damagedFields) {
      const field = (colony.fields ?? []).find(
        (candidate) => candidate.fieldIndex === damagedField.fieldIndex,
      );
      if (field) await this.colonyFieldRepo.save(field);
    }
    await this.colonyStatsRepo.save(colony.stats);
    await this.colonyRepo.save(colony);
    for (const damagedField of damagedFields) {
      if (damagedField.status !== 'DESTROYED') continue;
      const building =
        this.gameData.getBuilding(damagedField.buildingId)?.name ??
        `#${damagedField.buildingId}`;
      await this.gameEvents.recordColony(
        `Das Gebäude ${building} auf Kolonie ${colony.name} wurde von der ${attacker.name} zerstört`,
        colony,
      );
    }

    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId: colony.userId,
      type: ColonyEventType.COLONY_ATTACKED,
      severity:
        attacker.hull <= 0
          ? ColonyEventSeverity.WARNING
          : ColonyEventSeverity.CRITICAL,
      message: `Die Kolonie wurde von Schiff #${attacker.id} angegriffen.`,
      payload: {
        attackerId: attacker.id,
        absorbed,
        remainingDamage,
        damagedFields,
        colonyShields: colony.stats.shields,
        log,
      },
    });

    await this.countCombat(attacker.hull <= 0 ? 1 : 0);

    const result = {
      defenderType: 'COLONY' as const,
      colonyShields: colony.stats.shields ?? 0,
      damagedFields,
      rounds: [
        {
          round: 1,
          attackerShields: attacker.shields,
          defenderShields: colony.stats.shields ?? 0,
          attackerHull: attacker.hull,
          defenderHull: 0,
          log,
        },
      ],
      winner:
        attacker.hull <= 0 ? ('defender' as const) : ('attacker' as const),
      attackerDestroyed: attacker.hull <= 0,
      defenderDestroyed: false,
    };
    return result;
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
