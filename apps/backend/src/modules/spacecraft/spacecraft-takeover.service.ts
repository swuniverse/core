import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { isVacationEffective, type SpacecraftTakeoverDto, MessageTargetKind } from '@swuniverse/shared';
import { User } from '../auth/user.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { GameEventService } from '../events/game-event.service';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService, type TransactionalNotifications } from '../messaging/messaging.service';
import { PrestigeService } from '../prestige/prestige.service';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';
import { Spacecraft, SpacecraftKind, SpacecraftStatus } from './entities/spacecraft.entity';
import { SpacecraftTakeover } from './entities/spacecraft-takeover.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { spacecraftSectorString } from './spacecraft-field';
import { leaveFleetInManager } from './fleet-leadership';
import { ORBIT_ORDER_LIFECYCLE, type OrbitOrderLifecyclePort } from './orbit-order-lifecycle.port';
import { releaseTractorBeam, sendTractorReleaseNotices, TRACTOR_RELEASE_LOCATION_RELATIONS, tractorReleaseNotice, type TractorReleaseNotice } from './tractor-beam-release';

const TAKEOVER_TICKS = 10;
const playerName = (user?: Pick<User, 'displayName' | 'username'> | null) => user?.displayName || user?.username || 'Unbekannt';
const BASE_PRESTIGE = 5;
const PRESTIGE_PER_MODULE_LEVEL = 3;

@Injectable()
export class SpacecraftTakeoverService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    private readonly messaging: MessagingService,
    private readonly gameEvents: GameEventService,
    private readonly crewEnhancement: CrewEnhancementService,
    @Optional()
    @Inject(ORBIT_ORDER_LIFECYCLE)
    private readonly orbitOrders?: OrbitOrderLifecyclePort,
  ) {}

  async start(attackerId: number, targetId: number, userId: number): Promise<SpacecraftTakeoverDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      if (attackerId === targetId) throw new BadRequestException('Ungültiges Ziel');
      const ships = await manager.find(Spacecraft, {
        where: { id: In([attackerId, targetId]) },
        relations: { user: true, modules: true },
        // Postgres rejects FOR UPDATE on the nullable side of the relation joins.
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      const attacker = ships.find((ship) => ship.id === attackerId);
      const target = ships.find((ship) => ship.id === targetId);
      if (!attacker || attacker.userId !== userId) throw new NotFoundException('Schiff nicht gefunden');
      if (!target) throw new BadRequestException('Ziel nicht gefunden');
      this.validate(attacker, target);
      if (attacker.energy <= 0) throw new BadRequestException('Keine Energie für die Übernahme');
      const assigned = await manager.count(CrewAssignment, { where: { spacecraftId: attacker.id } });
      if (assigned < Math.max(1, attacker.crewRequired)) throw new BadRequestException('Nicht genug Crew');
      const existing = await manager.findOne(SpacecraftTakeover, {
        where: [{ attackerId }, { targetId }, { attackerId: targetId }, { targetId: attackerId }],
      });
      if (existing) throw new BadRequestException('Ein beteiligtes Schiff ist bereits in einer Übernahme');
      const prestigeCost = BASE_PRESTIGE + (target.modules ?? []).reduce((sum, module) => sum + module.level * PRESTIGE_PER_MODULE_LEVEL, 0);
      if ((attacker.user?.prestige ?? 0) < prestigeCost) throw new BadRequestException('Nicht genug Ansehen');
      await this.prestige.change(userId, -prestigeCost, `Übernahme von ${target.name} gestartet`, manager);
      const takeover = await manager.save(manager.create(SpacecraftTakeover, {
        attackerId, targetId, attackerUserId: userId, targetUserId: target.userId,
        ticksRemaining: TAKEOVER_TICKS, prestigeCost,
      }));
      // STU `startTakeover`: the target leaves its fleet right away.
      const leftFleet = target.fleetId != null;
      const orbitOrderNotify = await leaveFleetInManager(manager, target, this.orbitOrders?.lifecycle);
      return { takeover, attacker, target, leftFleet, orbitOrderNotify };
    });
    await result.orbitOrderNotify();
    // STU `sendStartPm`: only the target's owner hears of it, from the attacking player.
    await this.messaging.sendFromPlayer(
      userId,
      result.target.userId,
      `Die ${result.attacker.name} von Spieler ${playerName(result.attacker.user)} hat mit der Übernahme der ${result.target.name} begonnen.\n${result.leftFleet ? 'Die Flotte wurde daher verlassen.\n' : ''}\nÜbernahme erfolgt in ${TAKEOVER_TICKS} Runden.`,
      MessageFolder.SHIP,
      { kind: MessageTargetKind.SPACECRAFT, id: result.target.id },
    );
    return this.toDto(result.takeover);
  }

  async cancel(attackerId: number, userId: number): Promise<SpacecraftTakeoverDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      const takeover = await manager.findOne(SpacecraftTakeover, { where: { attackerId, attackerUserId: userId }, lock: { mode: 'pessimistic_write' } });
      if (!takeover) throw new NotFoundException('Keine laufende Übernahme');
      await this.cancelInManager(manager, takeover);
      return takeover;
    });
    await this.notify(result, await this.cancelText(this.dataSource.manager, result));
    return this.toDto(result);
  }

  /**
   * STU `cancelBothTakeover`: ends the takeovers these ships take part in. Only the
   * target's side names the `cause`. `keepTowed` (flight, STU without force) keeps a
   * takeover whose attacker holds its target in the tractor beam; `passiveOnly`
   * ends only takeovers of these ships (STU `TroopTransferUtility`).
   */
  async cancelForShipsInTransaction(
    shipIds: number[],
    transaction: TransactionalNotifications,
    { cause = '', nowait = true, keepTowed = false, passiveOnly = false }: { cause?: string; nowait?: boolean; keepTowed?: boolean; passiveOnly?: boolean } = {},
  ): Promise<void> {
    const { manager } = transaction;
    const takeovers = await manager.find(SpacecraftTakeover, {
      where: passiveOnly ? [{ targetId: In(shipIds) }] : [{ attackerId: In(shipIds) }, { targetId: In(shipIds) }],
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write', ...(nowait ? { onLocked: 'nowait' as const } : {}) },
    });
    for (const takeover of takeovers) {
      if (keepTowed) {
        const attacker = await manager.findOne(Spacecraft, { where: { id: takeover.attackerId }, select: { id: true, tractoredShipId: true } });
        if (attacker?.tractoredShipId === takeover.targetId) continue;
      }
      await this.cancelInManager(manager, takeover);
      const passive = shipIds.includes(takeover.targetId);
      await this.notify(takeover, await this.cancelText(manager, takeover, passive ? cause : ''), transaction);
    }
  }

  async processTick(shipId: number): Promise<SpacecraftTakeoverDto | null> {
    const outcome = await this.dataSource.transaction(async (manager) => {
      const takeover = await manager.findOne(SpacecraftTakeover, { where: { attackerId: shipId }, lock: { mode: 'pessimistic_write' } });
      if (!takeover) return null;
      takeover.ticksRemaining -= 1;
      const releaseNotices: TractorReleaseNotice[] = [];
      if (takeover.ticksRemaining > 0) {
        await manager.save(takeover);
        return { takeover, completed: false, target: null as Spacecraft | null, releaseNotices, progress: await this.names(manager, takeover) };
      }
      const target = await manager.findOne(Spacecraft, { where: { id: takeover.targetId }, relations: TRACTOR_RELEASE_LOCATION_RELATIONS, lock: { mode: 'pessimistic_write', tables: ['spacecraft'] } });
      const attacker = await manager.findOne(Spacecraft, { where: { id: takeover.attackerId }, lock: { mode: 'pessimistic_write' } });
      if (!target || !attacker) { await this.cancelInManager(manager, takeover); return { takeover, completed: false, target: null, releaseNotices }; }
      const [previousOwner, newOwner, shipClass] = await Promise.all([
        manager.findOneBy(User, { id: takeover.targetUserId }),
        manager.findOneBy(User, { id: takeover.attackerUserId }),
        manager.findOneBy(ShipClassDef, { id: target.shipClassId }),
      ]);
      const finished = { previousOwner: playerName(previousOwner), newOwner: playerName(newOwner), className: shipClass?.name ?? 'Unbekannt', sector: spacecraftSectorString(target) };
      target.userId = takeover.attackerUserId;
      target.user = attacker.user;
      target.fleetId = null;
      target.fleet = null;
      const puller = await manager.findOne(Spacecraft, { where: { tractoredShipId: target.id }, relations: TRACTOR_RELEASE_LOCATION_RELATIONS, lock: { mode: 'pessimistic_write', tables: ['spacecraft'] } });
      if (puller) {
        releaseTractorBeam(puller);
        await manager.save(puller);
        releaseNotices.push(tractorReleaseNotice(puller, target));
      }
      const held = target.tractoredShipId ? await manager.findOne(Spacecraft, { where: { id: target.tractoredShipId } }) : null;
      if (held) releaseNotices.push(tractorReleaseNotice(target, held));
      releaseTractorBeam(target);
      await manager.update(CrewAssignment, { spacecraftId: attacker.id }, { userId: takeover.attackerUserId });
      await manager.save(target);
      await this.crewEnhancement.enhanceSpacecraft(attacker.id, CrewEnhancementEvent.SPACECRAFT_TAKEOVER, manager);
      await manager.remove(takeover);
      return { takeover, completed: true, target, releaseNotices, finished };
    });
    if (!outcome) return null;
    await sendTractorReleaseNotices(this.messaging, outcome.releaseNotices);
    const { takeover } = outcome;
    if ('progress' in outcome && outcome.progress) {
      // STU `sendRemainingPm`: to the target's owner from the attacker, to the attacker from Niemand.
      const text = `Die Übernahme der ${outcome.progress.target} durch die ${outcome.progress.attacker} erfolgt in ${takeover.ticksRemaining} Runde(n).`;
      await this.messaging.sendFromPlayer(takeover.attackerUserId, takeover.targetUserId, text, MessageFolder.SHIP, { kind: MessageTargetKind.SPACECRAFT, id: takeover.targetId });
      await this.messaging.sendSystem(takeover.attackerUserId, text, undefined, MessageFolder.SHIP, { kind: MessageTargetKind.SPACECRAFT, id: takeover.attackerId });
    }
    if (outcome.completed && outcome.target && 'finished' in outcome && outcome.finished) {
      // STU `finishTakeover`: one message to each owner and the history entry.
      const { target } = outcome;
      const { previousOwner, newOwner, className, sector } = outcome.finished;
      await this.gameEvents.recordSpacecraft(`Die ${target.name} (${className}) von Spieler ${previousOwner} wurde in Sektor ${sector} durch ${newOwner} übernommen`, target);
      await this.messaging.sendFromPlayer(takeover.attackerUserId, takeover.targetUserId, `Die ${target.name} wurde von Spieler ${newOwner} übernommen`, MessageFolder.SHIP);
      await this.messaging.sendSystem(takeover.attackerUserId, `Die ${target.name} von Spieler ${previousOwner} wurde übernommen`, undefined, MessageFolder.SHIP, { kind: MessageTargetKind.SPACECRAFT, id: target.id });
    }
    return this.toDto(takeover, outcome.completed);
  }

  private validate(attacker: Spacecraft, target: Spacecraft) {
    if (target.kind !== SpacecraftKind.SHIP || target.userId === attacker.userId) throw new BadRequestException('Nur fremde Schiffe können übernommen werden');
    if (attacker.carriedById != null || target.carriedById != null) throw new BadRequestException('Schiffe im Hangar können nicht übernommen werden');
    if (attacker.locationId !== target.locationId) throw new BadRequestException('Ziel muss sich auf demselben Feld befinden');
    if (attacker.status !== SpacecraftStatus.IDLE || target.status !== SpacecraftStatus.IDLE) throw new BadRequestException('Beide Schiffe müssen stillstehen');
    if (target.crew > 0) throw new BadRequestException('Das Zielschiff ist bemannt');
    if (target.user?.isNpc) throw new BadRequestException('NPC-Schiffe können nicht übernommen werden');
    if (target.user && isVacationEffective(target.user)) throw new BadRequestException('Der Spieler befindet sich im Urlaubsmodus');
  }

  private async names(manager: EntityManager, takeover: SpacecraftTakeover) {
    const ships = await manager.find(Spacecraft, { where: { id: In([takeover.attackerId, takeover.targetId]) }, select: { id: true, name: true } });
    const name = (id: number) => ships.find((ship) => ship.id === id)?.name ?? 'Schiff';
    return { attacker: name(takeover.attackerId), target: name(takeover.targetId) };
  }

  /** STU `sendCancelPm`: `Die Übernahme der %s wurde abgebrochen%s`, plus the SWU refund note. */
  private async cancelText(manager: EntityManager, takeover: SpacecraftTakeover, cause = ''): Promise<string> {
    const target = await manager.findOne(Spacecraft, { where: { id: takeover.targetId }, select: { id: true, name: true } });
    return `Die Übernahme der ${target?.name ?? 'Schiff'} wurde abgebrochen${cause}. Das eingesetzte Ansehen wurde erstattet.`;
  }

  private async cancelInManager(manager: EntityManager, takeover: SpacecraftTakeover) {
    await this.prestige.change(takeover.attackerUserId, takeover.prestigeCost, 'Abgebrochene Schiffsübernahme erstattet', manager);
    await manager.remove(takeover);
  }

  private async notify(takeover: SpacecraftTakeover, body: string, transaction?: TransactionalNotifications) {
    await Promise.all([
      this.messaging.sendSystem(takeover.attackerUserId, body, undefined, MessageFolder.SHIP, { kind: MessageTargetKind.SPACECRAFT, id: takeover.attackerId }, false, transaction),
      this.messaging.sendSystem(takeover.targetUserId, body, undefined, MessageFolder.SHIP, undefined, false, transaction),
    ]);
  }

  private toDto(takeover: SpacecraftTakeover, completed = false): SpacecraftTakeoverDto {
    return { attackerId: takeover.attackerId, targetId: takeover.targetId, ticksRemaining: takeover.ticksRemaining, totalTicks: TAKEOVER_TICKS, prestigeCost: takeover.prestigeCost, completed };
  }
}
