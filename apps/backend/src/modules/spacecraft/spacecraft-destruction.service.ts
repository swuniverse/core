import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { SpacecraftSelfDestructResultDto } from '@swuniverse/shared';
import { WsEventType } from '@swuniverse/shared';
import { DataSource, EntityManager } from 'typeorm';
import { ColonyFabricationQueueType } from '../colony/entities/colony-fabrication-queue.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import {
  MessagingService,
  type TransactionalNotifications,
} from '../messaging/messaging.service';
import { GameGateway } from '../websocket/game.gateway';
import { ShipDistressSignal } from './entities/ship-distress-signal.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { User } from '../auth/user.entity';
import { NpcKey } from '../auth/npc-account.service';
import { SpacecraftWreck } from './entities/spacecraft-wreck.entity';
import {
  Spacecraft,
  SpacecraftKind,
  SpacecraftStatus,
} from './entities/spacecraft.entity';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { GameEventService } from '../events/game-event.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { PrestigeService } from '../prestige/prestige.service';
import { GameDataService } from '../game-data/game-data.service';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';
import { EscapePodService, isEscapePod } from './escape-pod.service';
import { SpacecraftTakeoverService } from './spacecraft-takeover.service';
import { SpacecraftTrackerService } from './spacecraft-tracker.service';
import { PlayerTradePostService } from '../trade/player-trade-post.service';
import {
  applyMovementState,
  assertMovementState,
  type MovementState,
} from './movement-state';
import { leaveFleetOnDestruction } from './fleet-leadership';
import { ShipHangarService } from './ship-hangar.service';
import { ORBIT_ORDER_LIFECYCLE, type OrbitOrderLifecyclePort } from './orbit-order-lifecycle.port';
import { SpacecraftDestructionCause, type SpacecraftDestroyer } from './spacecraft-destruction-cause';
import { spacecraftSectorString } from './spacecraft-field';
import { releaseTractorBeam, sendTractorReleaseNotices, tractorReleaseNotice } from './tractor-beam-release';
import { spacecraftMessageTarget } from './spacecraft-status.util';
import { MessageFolder } from '../messaging/message-folder';
import { FieldTransitionExecutor } from './field-transition-executor';

/** STU `ShowSelfDestruct`/`SelfDestruct`: the first six hex digits of md5(ship name). */
export function selfDestructCode(shipName: string): string {
  return createHash('md5').update(shipName).digest('hex').slice(0, 6);
}

/** STU `SpacecraftDestructionCauseEnum::getHistoryEntryText`. */
function destructionHistoryText(
  cause: SpacecraftDestructionCause,
  ship: Spacecraft,
  destroyerName = '',
): string {
  const sector = spacecraftSectorString(ship);
  const victim = `Die ${ship.name} (${ship.shipClass.name})`;
  const fight = `${victim} wurde in Sektor ${sector} von der ${destroyerName} zerstört`;
  switch (cause) {
    case SpacecraftDestructionCause.FIELD_DAMAGE:
      return `${victim} wurde beim Einflug in Sektor ${sector} zerstört`;
    case SpacecraftDestructionCause.ALERT_YELLOW:
      return `[b][color=yellow]Alarm-Gelb:[/color][/b] ${fight}`;
    case SpacecraftDestructionCause.ALERT_RED:
      return `[b][color=red]Alarm Rot:[/color][/b] ${fight}`;
    case SpacecraftDestructionCause.ESCAPE_TRACTOR:
      return `${victim} wurde bei einem Fluchtversuch in Sektor ${sector} zerstört`;
    case SpacecraftDestructionCause.SELF_DESTRUCTION:
      return `${victim} hat sich in Sektor ${sector} selbst zerstört`;
    case SpacecraftDestructionCause.ANOMALY_DAMAGE:
      return `${victim} wurde beim Einflug in Sektor ${sector} durch die Anomalie ${destroyerName} zerstört`;
    default:
      return fight;
  }
}

/**
 * Canonical terminal-state transition for destroyed ships.
 * Countdown, cancellation and blast damage are deliberately deferred; no schema
 * for those speculative mechanics belongs in the immediate-destruction model.
 */
@Injectable()
export class SpacecraftDestructionService {
  private destructionListeners: Array<
    (info: { shipId: number; userId: number; privateToUserId: number | null }) => Promise<void>
  > = [];

  /** Wird nach dem Zerstören eines **privaten** Schiffs (`privateToUserId`) aufgerufen, z. B. vom Auftrag des Hutten. */
  registerPrivateShipDestroyedListener(
    listener: (info: { shipId: number; userId: number; privateToUserId: number | null }) => Promise<void>,
  ): void {
    this.destructionListeners.push(listener);
  }

  constructor(
    private readonly dataSource: DataSource,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly gateway: GameGateway,
    private readonly messagingService: MessagingService,
    private readonly gameEvents: GameEventService,
    private readonly prestige: PrestigeService,
    private readonly gameData: GameDataService,
    private readonly crewEnhancement: CrewEnhancementService = {
      enhanceSpacecraft: async () => undefined,
    } as unknown as CrewEnhancementService,
    private readonly escapePods: EscapePodService = {
      launchForShip: async () => null,
    } as unknown as EscapePodService,
    private readonly takeoverService: SpacecraftTakeoverService = {
      cancelForShipsInTransaction: async () => undefined,
    } as unknown as SpacecraftTakeoverService,
    private readonly trackerService: SpacecraftTrackerService = {
      clearTrackingTarget: async () => undefined,
    } as unknown as SpacecraftTrackerService,
    @Optional() private readonly playerTradePosts?: PlayerTradePostService,
    @Optional()
    @Inject(ORBIT_ORDER_LIFECYCLE)
    private readonly orbitOrders?: OrbitOrderLifecyclePort,
    @Optional() private readonly hangar?: ShipHangarService,
    @Optional() private readonly transitions?: FieldTransitionExecutor,
  ) {}

  async selfDestructCode(shipId: number, userId: number): Promise<{ code: string }> {
    const ship = await this.dataSource
      .getRepository(Spacecraft)
      .findOne({ where: { id: shipId, userId }, select: { id: true, name: true } });
    if (!ship) throw new NotFoundException('Schiff nicht gefunden');
    return { code: selfDestructCode(ship.name) };
  }

  async selfDestruct(
    shipId: number,
    userId: number,
    code: string,
  ): Promise<SpacecraftSelfDestructResultDto> {
    let prestigeNote = '';
    let afterCommit: () => Promise<void> = async () => undefined;
    let releasedTowedId: number | null = null;
    const result = await this.dataSource.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, {
        where: { id: shipId, userId },
        relations: ['shipClass'],
        // Lock the ship row only; Postgres refuses FOR UPDATE on the outer join.
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      if (ship.status === SpacecraftStatus.DESTROYED) {
        return {
          spacecraftId: ship.id,
          status: 'DESTROYED' as const,
          alreadyDestroyed: true,
        };
      }
      if (code.trim() !== selfDestructCode(ship.name)) {
        throw new BadRequestException('Der Selbstzerstörungscode war fehlerhaft');
      }
      const assignments = await manager.find(CrewAssignment, {
        where: { spacecraftId: ship.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (ship.crewRequired > 0 && assignments.length === 0) {
        throw new BadRequestException(
          'Für die Selbstzerstörung muss mindestens ein Crewmitglied an Bord sein',
        );
      }
      ship.location = await this.loadLocation(ship, manager);
      // STU `SelfDestruct`: a ship towed through hyperspace is dropped out of it.
      if (this.runtimeState.initialize(ship).WARPDRIVE?.active) releasedTowedId = ship.tractoredShipId;
      const finalized = await this.finalizeInManager(manager, ship, 'SELF_DESTRUCT');
      await this.gameEvents.recordSpacecraft(
        destructionHistoryText(SpacecraftDestructionCause.SELF_DESTRUCTION, ship),
        ship,
        manager,
      );
      // STU `SelfDestruct::createNegativePrestigeLog`: the owner loses the hull's prestige.
      const loss = -Math.abs(ship.shipClass.prestige ?? 0);
      prestigeNote = `[b][color=red]${loss}[/color][/b] Ansehen erhalten für die Selbstzerstörung von: ${ship.shipClass.name}`;
      if (loss !== 0) {
        await this.prestige.change(
          userId,
          loss,
          `${loss} Ansehen erhalten für die Selbstzerstörung von: ${ship.shipClass.name}`,
          manager,
        );
      }
      afterCommit = finalized.notifyAfterCommit;
      return {
        spacecraftId: ship.id,
        status: 'DESTROYED' as const,
        alreadyDestroyed: false,
      };
    });
    await afterCommit();

    if (!result.alreadyDestroyed) {
      this.emitDestroyed(userId, shipId, 'Selbstzerstörung ausgeführt');
      // STU `SelfDestruct::sendSystemMessage`.
      await this.messagingService.sendSystem(userId, prestigeNote);
    }
    const released =
      releasedTowedId == null
        ? null
        : await this.dataSource.getRepository(Spacecraft).findOne({
            where: { id: releasedTowedId },
            relations: ['location', 'location.galaxyField', 'location.systemField'],
          });
    if (released) await this.transitions?.reactInPlace(released);
    return result;
  }

  async saveUnlessDestroyed(
    ship: Spacecraft,
    original?: MovementState,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const persisted = await manager.findOne(Spacecraft, {
        where: { id: ship.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!persisted || persisted.status === SpacecraftStatus.DESTROYED) {
        return false;
      }
      // A surviving combat participant must retain its ongoing scrapping lifecycle.
      if (persisted.status === SpacecraftStatus.UNDER_SCRAPPING) {
        ship.status = SpacecraftStatus.UNDER_SCRAPPING;
        ship.runtimeSystems = {};
      }
      if (original) {
        if (original.modules) {
          persisted.modules = await manager.find(SpacecraftModule, {
            where: { spacecraftId: ship.id },
            order: { id: 'ASC' },
            lock: { mode: 'pessimistic_write', onLocked: 'nowait' },
          });
        }
        assertMovementState(persisted, original);
        applyMovementState(persisted, ship);
      }
      await manager.save(original ? persisted : ship);
      return true;
    });
  }

  async saveCombatSurvivor(ship: Spacecraft): Promise<boolean> {
    ship.status = SpacecraftStatus.IDLE;
    return this.saveUnlessDestroyed(ship);
  }

  /**
   * STU `SpacecraftDestruction::destroy` for fights, alert reactions and failed
   * tractor escapes. Returns the lines STU adds to the fight information.
   */
  async destroyFromCombat(
    shipId: number,
    destroyer?: SpacecraftDestroyer,
    cause = SpacecraftDestructionCause.SHIP_FIGHT,
  ): Promise<string[]> {
    const { lines, afterCommit } = await this.dataSource.transaction((manager) =>
      this.destroyFromCombatInManager(manager, shipId, destroyer, cause),
    );
    await afterCommit();
    return lines;
  }

  /** `destroyFromCombat` inside the caller's transaction; run `afterCommit` once it committed. */
  async destroyFromCombatInManager(
    manager: EntityManager,
    shipId: number,
    destroyer?: SpacecraftDestroyer,
    cause = SpacecraftDestructionCause.SHIP_FIGHT,
  ): Promise<{ lines: string[]; afterCommit: () => Promise<void> }> {
    let afterCommit: () => Promise<void> = async () => undefined;
    const ship = await manager.findOne(Spacecraft, {
      where: { id: shipId },
      relations: ['shipClass'],
      // Lock the ship row only; Postgres refuses FOR UPDATE on the outer join.
      lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
    });
    if (!ship || ship.status === SpacecraftStatus.DESTROYED) return { lines: [], afterCommit: async () => undefined };
    ship.location = await this.loadLocation(ship, manager);
    const { evacuationLine, notifyAfterCommit } = await this.finalizeInManager(
      manager,
      ship,
      'COMBAT',
    );
    afterCommit = notifyAfterCommit;
    // STU `PrestigeGain` counts empty pods five times, but runs after `CrewEvacuation` emptied every pod.
    const classPrestige = ship.shipClass.prestige ?? 0;
    const prestige = classPrestige * (isEscapePod(ship) ? 5 : 1);
    // STU `EnhanceDestroyingCrew`: the attacking ship gains prestige x 100 percent.
    if (destroyer?.shipId != null && classPrestige !== 0) {
      await this.crewEnhancement.enhanceSpacecraft(
        destroyer.shipId,
        CrewEnhancementEvent.SPACECRAFT_DESTRUCTION,
        manager,
        classPrestige * 100,
      );
    }
    if (destroyer && prestige !== 0) {
      await this.prestige.change(
        destroyer.userId,
        prestige,
        `${prestige} Ansehen erhalten für die Zerstörung von: ${ship.shipClass.name}`,
        manager,
      );
    }
    // STU `PrestigeGain`: a system message only for negative prestige.
    if (destroyer && prestige < 0) {
      const notifyBefore = afterCommit;
      const text = `[b][color=red]${prestige}[/color][/b] Ansehen erhalten für die Zerstörung von: ${ship.shipClass.name}`;
      afterCommit = async () => {
        await notifyBefore();
        await this.messagingService.sendSystem(destroyer.userId, text);
      };
    }
    await this.gameEvents.recordSpacecraft(
      destructionHistoryText(cause, ship, destroyer?.name),
      ship,
      manager,
    );
    const notify = afterCommit;
    return {
      lines: evacuationLine ? [evacuationLine] : [],
      afterCommit: async () => {
        await notify();
        if (!ship.rpgHidden) this.emitDestroyed(ship.userId, shipId, 'Im Kampf zerstört');
      },
    };
  }

  /**
   * Destroys a spacecraft inside the caller's transaction, e.g. through an
   * anomaly or field damage. Notifications follow the commit when a
   * transaction is given; `detail` replaces the default destruction notice.
   * `anomalyName` names the anomaly in the history entry.
   */
  async destroyInManager(
    manager: EntityManager,
    shipId: number,
    reason: 'ANOMALY' | 'FIELD_DAMAGE',
    transaction?: TransactionalNotifications,
    detail?: string,
    anomalyName?: string,
  ): Promise<{ evacuatedCrew: number } | null> {
    const ship = await manager.findOne(Spacecraft, {
      where: { id: shipId },
      relations: ['shipClass'],
      // Lock the ship row only; Postgres refuses FOR UPDATE on the outer join.
      lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
    });
    if (!ship || ship.status === SpacecraftStatus.DESTROYED) return null;
    const ownerId = ship.userId;
    ship.location = await this.loadLocation(ship, manager);
    const { notifyAfterCommit, evacuatedCrew } = await this.finalizeInManager(manager, ship, reason);
    await this.gameEvents.recordSpacecraft(
      destructionHistoryText(
        reason === 'ANOMALY' ? SpacecraftDestructionCause.ANOMALY_DAMAGE : SpacecraftDestructionCause.FIELD_DAMAGE,
        ship,
        anomalyName,
      ),
      ship,
      manager,
    );
    const notify = () => {
      if (ship.rpgHidden) {
        void notifyAfterCommit();
        return;
      }
      this.emitDestroyed(
        ownerId,
        shipId,
        detail ?? (reason === 'FIELD_DAMAGE' ? 'Durch Feldschaden zerstört' : 'Durch eine Anomalie zerstört'),
      );
      void notifyAfterCommit();
    };
    if (transaction) transaction.afterCommit.push(notify);
    else notify();
    return { evacuatedCrew };
  }

  private emitDestroyed(userId: number, shipId: number, detail: string): void {
    this.gateway.emitToUser(userId, WsEventType.SPACECRAFT_EVENT, {
      shipId,
      type: 'DESTROYED',
      detail,
    });
    this.gateway.emitToAll(WsEventType.DISTRESS_CHANGED, {
      type: 'DISTRESS_CHANGED',
      shipId,
    });
  }

  async finalizeInManager(
    manager: EntityManager,
    ship: Spacecraft,
    reason: 'COMBAT' | 'SELF_DESTRUCT' | 'ANOMALY' | 'FIELD_DAMAGE',
  ): Promise<{ evacuatedCrew: number; evacuationLine: string | null; notifyAfterCommit: () => Promise<void> }> {
    const takeoverNotices: Array<() => void> = [];
    await this.takeoverService.cancelForShipsInTransaction(
      [ship.id],
      { manager, afterCommit: takeoverNotices },
      // STU CancelTakeover; only ships are taken over, and only the target's side names the cause.
      { cause: ', da das Schiff zerstört wurde', nowait: false },
    );
    // Hangar: each carried ship escapes with chance 1:X by size, the others go down with their carrier.
    const lostWithCarrier: Array<() => Promise<void>> = [];
    if (this.hangar) {
      const { lost } = await this.hangar.resolveCarrierDestroyed(
        manager,
        ship,
        (odds) => Math.floor(Math.random() * odds) === 0,
      );
      for (const child of lost) {
        lostWithCarrier.push((await this.finalizeInManager(manager, child, reason)).notifyAfterCommit);
      }
    }
    const orbitOrderNotify = await leaveFleetOnDestruction(
      manager,
      ship,
      this.orbitOrders?.lifecycle,
    );
    await this.trackerService.clearTrackingTarget(manager, ship.id);
    // STU `TransformToTrumfield`: only beamable storage reaches the wreck; torpedoes are cleared (`ClearTorpedo`).
    const beamable = (commodityId: number) => this.gameData.getCommodity(commodityId)?.isBeamable === true;
    const [cargo, installedModules] = await Promise.all([
      manager.find(CargoItem, { where: { spacecraftId: ship.id } }),
      manager.find(SpacecraftModule, { where: { spacecraftId: ship.id } }),
    ]);
    // STU `LeaveIntactModules`: half of the distinct fully intact modules, none for shuttles, at most one for pirates.
    const shipClass = ship.shipClass ?? (await manager.findOneBy(ShipClassDef, { id: ship.shipClassId }));
    const intactCommodities = ['SHUTTLE', 'WORKBEE'].includes(shipClass?.role ?? '')
      ? []
      : [
          ...new Set(
            installedModules
              .filter((module) => module.integrity >= 100)
              .flatMap((module) => {
                const item = this.gameData
                  .getAllFabricationItems()
                  .find(
                    (candidate) =>
                      candidate.queueType === ColonyFabricationQueueType.MODULE &&
                      candidate.moduleType === module.moduleType &&
                      (candidate.shipyardType ?? module.category) === module.category &&
                      (candidate.moduleLevel ?? module.level) === module.level,
                  );
                return item ? [item.outputCommodityId] : [];
              }),
          ),
        ];
    const owner = intactCommodities.length
      ? await manager.findOne(User, { where: { id: ship.userId } })
      : null;
    const leaveCount = Math.ceil(intactCommodities.length / 2);
    const modules = intactCommodities
      .map((commodityId) => ({ commodityId, order: Math.random() }))
      .sort((left, right) => left.order - right.order)
      .slice(0, owner?.npcKey === NpcKey.PIRATES ? Math.min(1, leaveCount) : leaveCount)
      .filter(({ commodityId }) => beamable(commodityId))
      .map(({ commodityId }) => ({ commodityId, amount: 1 }));
    const location = ship.location ?? (await this.loadLocation(ship, manager));
    // STU `TradepostDestruction`: part of the post's stock joins the wreck.
    // Its messages are stored here; their live notice is skipped like on deletion.
    const salvage =
      ship.kind === SpacecraftKind.STATION && this.playerTradePosts
        ? await this.playerTradePosts.destroyForStation(manager, ship, {
            manager,
            afterCommit: [],
          })
        : [];
    const wreckCargo = new Map<number, number>();
    for (const item of [...cargo, ...salvage]) {
      if (!beamable(item.commodityId)) continue;
      wreckCargo.set(
        item.commodityId,
        (wreckCargo.get(item.commodityId) ?? 0) + item.amount,
      );
    }
    // Crew moves into a pod (or dies), so the wreck must not count it a second time.
    const evacuation = await this.escapePods.launchForShip(manager, ship);
    await manager.save(
      manager.create(SpacecraftWreck, {
        formerShipClassId: ship.shipClassId,
        locationId: ship.locationId,
        location,
        // Das Wrack eines privaten Schiffs (Hutten-Auftrag) bleibt privat und zerfällt nicht.
        ownerUserId: ship.privateToUserId ?? null,
        hull: Math.ceil(ship.hullMax / 20),
        crewCount: 0,
        cargo: [...wreckCargo].map(([commodityId, amount]) => ({
          commodityId,
          amount,
        })),
        modules,
        torpedoes: [],
      }),
    );
    const puller = await manager.findOne(Spacecraft, {
      where: { tractoredShipId: ship.id },
      lock: { mode: 'pessimistic_write' },
    });
    // STU `ClearTractoringBeam`.
    const pullerNotify = puller
      ? () =>
          this.messagingService.sendSystem(
            puller.userId,
            `Die im Traktorstrahl der ${puller.name} befindliche ${ship.name} wurde zerstört`,
            undefined,
            puller.kind === SpacecraftKind.STATION ? MessageFolder.STATION : MessageFolder.SHIP,
            spacecraftMessageTarget(puller),
          )
      : async () => undefined;
    if (puller) {
      releaseTractorBeam(puller);
      await manager.save(puller);
    }
    // STU `TractorBeamShipSystem::handleDestruction`.
    const held = ship.tractoredShipId
      ? await manager.findOne(Spacecraft, { where: { id: ship.tractoredShipId } })
      : null;
    const releaseNotices = held ? [tractorReleaseNotice({ userId: ship.userId, location }, held)] : [];
    ship.tractoredShipId = null;
    ship.tractoredShip = null;
    ship.hull = 0;
    ship.status = SpacecraftStatus.DESTROYED;
    ship.fleetId = null;
    const systems = this.runtimeState.initialize(ship);
    for (const state of Object.values(systems)) {
      if (state) state.active = false;
    }
    ship.runtimeSystems = systems;
    await manager.save(ship);

    const distress = await manager.findOne(ShipDistressSignal, {
      where: { spacecraftId: ship.id, active: true },
      lock: { mode: 'pessimistic_write' },
    });
    if (distress) {
      distress.active = false;
      distress.stoppedAt = new Date();
      await manager.save(distress);
    }
    // STU `ShipUndocking::undockShip`: every docked ship hears it was undocked; the FK clears `dockedAtId`.
    const undocked =
      ship.kind === SpacecraftKind.STATION
        ? await manager.find(Spacecraft, { where: { dockedAtId: ship.id } })
        : [];
    const destroyedInfo = { shipId: ship.id, userId: ship.userId, privateToUserId: ship.privateToUserId ?? null };
    await manager.remove(ship);
    return {
      evacuatedCrew: evacuation?.crewCount ?? 0,
      evacuationLine: evacuation?.line ?? null,
      notifyAfterCommit: async () => {
        for (const notify of takeoverNotices) notify();
        await orbitOrderNotify();
        await pullerNotify();
        await sendTractorReleaseNotices(this.messagingService, releaseNotices);
        for (const docked of undocked)
          await this.messagingService.sendFromPlayer(
            ship.userId,
            docked.userId,
            `Die ${docked.name} wurde von der ${ship.name} abgedockt`,
            MessageFolder.SHIP,
            spacecraftMessageTarget(docked),
          );
        for (const notify of lostWithCarrier) await notify();
        if (destroyedInfo.privateToUserId != null)
          for (const listener of this.destructionListeners) await listener(destroyedInfo);
      },
    };
  }

  private async loadLocation(
    ship: Spacecraft,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<SpaceLocation> {
    const location = await manager.findOne(SpaceLocation, {
      where: { id: ship.locationId },
      relations: ['galaxyField', 'systemField', 'systemField.starSystem'],
    });
    if (!location) throw new NotFoundException('Position des Schiffs nicht gefunden');
    return location;
  }
}
