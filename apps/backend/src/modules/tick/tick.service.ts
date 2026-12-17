import { ForcePointsService } from './force-points.service';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CronExpression } from '@nestjs/schedule';
import { GatedCron } from '../deployment/gated-schedule.decorator';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import type { ColonyTickEvent } from '@swuniverse/shared';
import { ColonyService } from '../colony/colony.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import { SpacecraftService } from '../spacecraft/spacecraft.service';
import { ResearchService } from '../research/research.service';
import { GameGateway } from '../websocket/game.gateway';
import { DashboardService } from '../dashboard/dashboard.service';
import { StatisticsService } from '../statistics/statistics.service';
import { FlightSignatureService } from '../spacecraft/flight-signature.service';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { TickFailureMailService } from './tick-failure-mail.service';
import { ShipyardCompletionService } from './shipyard-completion.service';
import { RepairCompletionService } from './repair-completion.service';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThanOrEqual, Not, Repository } from 'typeorm';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { User } from '../auth/user.entity';
import type { ColonyBalanceModifiers } from '../colony/colony-balance';
import { ColonyBalanceModifiersLoader } from '../colony/colony-balance-modifiers.loader';
import { UserLockService } from '../auth/user-lock.service';
import { isVacationEffective, WsEventType } from '@swuniverse/shared';
import { resolveSpaceLocation } from '../spacecraft/spacecraft-field';
import {
  GameTickState,
  GameTickStatus,
  GameTickType,
} from './entities/game-tick-state.entity';
import {
  DEFAULT_GAME_TIMEZONE,
  getHourInTimezone,
} from './maintenance.service';
import { GameRoundService } from './game-round.service';
import { UserSettingsReader } from '../settings/user-settings-reader';
import { GameStatusService } from '../game-status/game-status.service';
import { WreckDecayService } from './wreck-decay.service';
import { EscapePodService, isEscapePod } from '../spacecraft/escape-pod.service';
import { AnomalyService } from '../anomaly/anomaly.service';

type StartedTick = { tickState: GameTickState; shouldRun: boolean };
type MainTickSchedule = '*' | number[];

const TICK_BATCH_SIZE = 50;
const COLONY_TICK_RELATIONS = ['fields', 'stats', 'changeable', 'celestialObject'];
const SPACECRAFT_TICK_RELATIONS = ['shipClass', 'location', 'location.galaxyField', 'location.systemField'];
const DEFAULT_MAIN_TICK_SCHEDULE_HOURS = '0,12,15,18,21';
const DEFAULT_MAIN_TICK_HOURS = [0, 12, 15, 18, 21];

@Injectable()
export class TickService {
  private readonly logger = new Logger(TickService.name);

  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyField)
    private readonly fieldRepo: Repository<ColonyField>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(GameTickState)
    private readonly tickStateRepo: Repository<GameTickState>,
    private readonly colonyService: ColonyService,
    private readonly colonyEventService: ColonyEventService,
    private readonly spacecraftService: SpacecraftService,
    private readonly researchService: ResearchService,
    private readonly gateway: GameGateway,
    private readonly config: ConfigService,
    private readonly dashboardService: DashboardService,
    private readonly statisticsService: StatisticsService,
    private readonly flightSignatureService: FlightSignatureService = {
      deleteExpired: async () => undefined,
    } as unknown as FlightSignatureService,
    private readonly colonyCrewService?: ColonyCrewService,
    private readonly messagingService?: MessagingService,
    private readonly userSettings?: UserSettingsReader,
    private readonly userLockService?: UserLockService,
    private readonly gameStatusService?: GameStatusService,
    private readonly wreckDecayService?: WreckDecayService,
    private readonly escapePodService?: EscapePodService,
    private readonly anomalyService?: AnomalyService,
    @Optional() private readonly failureMail?: TickFailureMailService,
    private readonly shipyardCompletions?: ShipyardCompletionService,
    @Optional() private readonly repairCompletions?: RepairCompletionService,
    @Optional() private readonly npcFleet?: NpcFleetService,
    @Optional() private readonly forcePoints?: ForcePointsService,
    private readonly gameRounds?: GameRoundService,
    @Optional() private readonly modifiersLoader?: ColonyBalanceModifiersLoader,
  ) {}

  @GatedCron(CronExpression.EVERY_HOUR, {
    timeZone: process.env.GAME_TIMEZONE?.trim() || DEFAULT_GAME_TIMEZONE,
  })
  async handleScheduledMainTick(): Promise<
    { tickNumber: number; status: string } | undefined
  > {
    const now = new Date();
    if (!this.isMainTickHourActive(now)) {
      this.logger.debug(
        `Main tick skipped at hour ${now.getHours()}; inactive schedule ${this.getMainTickScheduleDescription()}`,
      );
      return undefined;
    }

    return this.handleTick();
  }

  getTickStatus(now = new Date()): {
    serverTime: string;
    previousTickAt: string;
    nextTickAt: string;
    currentTickIndex: number;
    totalTicks: number;
  } {
    const scheduleHours = this.expandMainTickScheduleHours();
    const serverTime = new Date(now);
    const previousTick = this.getPreviousMainTickAt(serverTime);
    const nextTick = new Date(previousTick);
    const currentTickIndex = scheduleHours.indexOf(previousTick.getHours());
    const nextTickIndex = (currentTickIndex + 1) % scheduleHours.length;

    if (nextTickIndex === 0) {
      nextTick.setDate(nextTick.getDate() + 1);
    }
    nextTick.setHours(scheduleHours[nextTickIndex], 0, 0, 0);

    return {
      serverTime: serverTime.toISOString(),
      previousTickAt: previousTick.toISOString(),
      nextTickAt: nextTick.toISOString(),
      currentTickIndex,
      totalTicks: scheduleHours.length,
    };
  }

  async handleTick(
    manualTickNumber?: number,
  ): Promise<{ tickNumber: number; status: string }> {
    const tickNumber = manualTickNumber ?? this.getMainTickNumber(new Date());
    try {
      return await this.runMainTick(tickNumber);
    } catch (error) {
      await this.failureMail?.notify({
        tickType: GameTickType.MAIN, tickNumber, status: GameTickStatus.FAILED,
        completedAt: new Date(), error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
      throw error;
    }
  }

  private async runMainTick(tickNumber: number): Promise<{ tickNumber: number; status: string }> {
    const { tickState, shouldRun } = await this.startTick(
      GameTickType.MAIN,
      tickNumber,
    );

    if (!shouldRun) {
      this.logger.warn(
        `Tick #${tickNumber} skipped; existing status is ${tickState.status}`,
      );
      return { tickNumber, status: tickState.status };
    }

    let processedColonyCount = 0;
    let processedShipCount = 0;
    let processedUserCount = 0;
    const previousGameStatus = await this.gameStatusService?.beginMainTick();

    try {
      this.logger.log(`Tick #${tickNumber} started`);

      const researchByUser = new Map<number, number>();
      const commodityProductionByUser = new Map<number, Map<number, number>>();
      const users = await this.userRepo.find({
        select: ['id', 'vacationMode', 'vacationStartedAt', 'faction'],
      });
      const balanceModifiers =
        (await this.modifiersLoader?.forUsers(users.map((user) => user.id))) ?? new Map();
      const vacationNow = new Date();
      const vacationUsers = new Set(
        users.filter((user) => isVacationEffective(user, vacationNow))
          .map((user) => user.id),
      );
      const colonyIds = await this.loadIds(this.colonyRepo);
      processedColonyCount = colonyIds.length;
      for (const idChunk of this.chunk(colonyIds, TICK_BATCH_SIZE)) {
        const colonies = await this.colonyRepo.find({
          where: { id: In(idChunk) },
          order: { id: 'ASC' },
          relations: COLONY_TICK_RELATIONS,
        });
        for (const colony of colonies) {
          if (
            colony.userId == null ||
            colony.isAbandoned
          )
            continue;
          // Shipyard jobs of vacationers finish in the minute runner (STU process tick).
          if (vacationUsers.has(colony.userId)) continue;
          const colonyUserId = colony.userId;
          const tickResult = await this.processColonyTick(
            colony,
            colonyUserId,
            tickNumber,
            balanceModifiers.get(colonyUserId),
          );
          researchByUser.set(
            colonyUserId,
            (researchByUser.get(colonyUserId) || 0) + tickResult.researchPoints,
          );
          if (!commodityProductionByUser.has(colonyUserId)) {
            commodityProductionByUser.set(colonyUserId, new Map());
          }
          const userProd = commodityProductionByUser.get(colonyUserId)!;
          for (const [commodityId, amount] of tickResult.productionDelta) {
            if (amount > 0) {
              userProd.set(
                commodityId,
                (userProd.get(commodityId) || 0) + amount,
              );
            }
          }
        }
      }

      const shipIds = await this.loadIds(this.shipRepo);
      processedShipCount = shipIds.length;
      for (const idChunk of this.chunk(shipIds, TICK_BATCH_SIZE)) {
        const ships = await this.shipRepo.find({
          where: { id: In(idChunk) },
          order: { id: 'ASC' },
          relations: SPACECRAFT_TICK_RELATIONS,
        });
        for (const ship of ships) await this.processSpacecraftTick(ship);
      }

      processedUserCount = users.length;
      for (const user of users) {
        await this.researchService.processTick(
          user.id,
          researchByUser.get(user.id) || 0,
          commodityProductionByUser.get(user.id) || new Map(),
          user.faction,
        );
        if (!vacationUsers.has(user.id) && this.colonyCrewService) {
          const removed = await this.colonyCrewService.enforceGlobalCrewLimit(
            user.id,
          );
          if (removed > 0) {
            await this.messagingService?.sendSystem(
              user.id,
              `${removed} Crewmitglieder haben wegen Überschreitung des globalen Crewlimits ihren Dienst quittiert.`,
              undefined,
              MessageFolder.COLONY,
            );
          }
        }
      }

      await this.forcePoints?.awardTick([...vacationUsers]);
      await this.anomalyService?.processTick(tickNumber);
      await this.escapePodService?.processTick();
      await this.wreckDecayService?.processTick();
      // NPC patrol ships (the Imperial Intimidator) fly their fields of the tick.
      await this.npcFleet?.movePatrols();
      await this.flightSignatureService.deleteExpired();
      await this.dashboardService.recordSnapshot();
      // Fehler werden in recordSnapshots protokolliert und brechen den Tick nicht ab.
      await this.statisticsService.recordSnapshots(new Date(tickNumber));
      await this.userLockService?.reduceActiveLocks();
      await this.completeMainTick(tickState);
    } catch (error) {
      await this.finishTick(
        tickState,
        GameTickStatus.FAILED,
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
      throw error;
    } finally {
      if (previousGameStatus) {
        await this.gameStatusService?.endMainTick(previousGameStatus);
      }
    }

    try {
      this.gateway.emitToAll(WsEventType.TICK, { tick: tickNumber });
    } catch (error) {
      this.logger.error(
        `Failed to broadcast completed tick #${tickNumber}`,
        error instanceof Error ? error.stack : String(error),
      );
    }

    this.logger.log(
      `Tick #${tickNumber} completed — ${processedColonyCount} colonies, ${processedShipCount} ships, ${processedUserCount} users processed`,
    );
    return { tickNumber, status: GameTickStatus.COMPLETED };
  }

  @GatedCron(CronExpression.EVERY_MINUTE, {
    timeZone: process.env.GAME_TIMEZONE?.trim() || DEFAULT_GAME_TIMEZONE,
  })
  async checkBuildingCompletions(recordEmptyRun = false) {
    const tickNumber = Date.now();
    try {
      return await this.runBuildingCompletions(recordEmptyRun, tickNumber);
    } catch (error) {
      await this.failureMail?.notify({
        tickType: GameTickType.BUILDING_COMPLETION, tickNumber, status: GameTickStatus.FAILED,
        completedAt: new Date(), error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
      throw error;
    }
  }

  private async runBuildingCompletions(
    recordEmptyRun: boolean,
    tickNumber: number,
  ) {
    const now = new Date();
    const activeBuilds = await this.fieldRepo.find({
      where: [
        { isBuilding: true, buildFinishesAt: LessThanOrEqual(now) },
        {
          terraformingId: Not(IsNull()),
          terraformingFinishesAt: LessThanOrEqual(now),
        },
        { domeFinishesAt: LessThanOrEqual(now) },
        { wreckRepairFinishesAt: LessThanOrEqual(now) },
      ],
      select: { id: true, colonyId: true },
    });
    const shipyardJobs =
      (await this.shipyardCompletions?.findDueJobs(now)) ?? [];
    // Empty scheduled runs leave no history row, including shipyard- or repair-only work.
    if (
      activeBuilds.length === 0 &&
      shipyardJobs.length === 0 &&
      !recordEmptyRun &&
      !(await this.repairCompletions?.hasWork(now))
    )
      return;

    const { tickState, shouldRun } = await this.startTick(
      GameTickType.BUILDING_COMPLETION,
      tickNumber,
    );
    if (!shouldRun) return;

    try {
      const colonyIds = [...new Set(activeBuilds.map((f) => f.colonyId))];
      const colonies =
        colonyIds.length === 0
          ? []
          : await this.colonyRepo.find({
              where: colonyIds.map((id) => ({ id })),
              relations: ['fields', 'stats', 'changeable', 'celestialObject'],
            });

      for (const colony of colonies) {
        if (colony.userId == null || colony.isAbandoned) continue;
        const events: ColonyTickEvent[] = [];
        await this.colonyService.checkBuildingCompletions(
          colony,
          events,
          tickNumber,
        );
        if (events.length === 0) continue;

        this.gateway.emitToUser(colony.userId, WsEventType.COLONY_UPDATED, {
          colonyId: colony.id,
        });
        this.gateway.emitToUser(colony.userId, WsEventType.COLONY_TICK_REPORT, {
          colonyId: colony.id,
          tick: tickNumber,
          events,
        });
      }

      await this.shipyardCompletions?.completeJobs(shipyardJobs);
      await this.repairCompletions?.run(now);
      await this.finishTick(tickState, GameTickStatus.COMPLETED);
    } catch (error) {
      await this.finishTick(
        tickState,
        GameTickStatus.FAILED,
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
      throw error;
    }
  }

  triggerManualTick(): Promise<{ tickNumber: number; status: string }> {
    const manualTickNumber = Date.now();
    this.logger.log(`Manual tick triggered by admin (#${manualTickNumber})`);
    return this.handleTick(manualTickNumber);
  }

  /** STU `ManualColonyTick`: the main tick's colony step for one colony, including its research. */
  async runColonyTick(colonyId: number): Promise<{ message: string }> {
    const colony = await this.colonyRepo.findOne({
      where: { id: colonyId },
      relations: COLONY_TICK_RELATIONS,
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    if (colony.userId == null || colony.isAbandoned)
      throw new BadRequestException('Die Kolonie gehört keinem Spieler');
    const userId = colony.userId;
    const result = await this.processColonyTick(colony, userId, Date.now());
    const user = await this.userRepo.findOne({ where: { id: userId }, select: ['id', 'faction'] });
    await this.researchService.processTick(userId, result.researchPoints, result.productionDelta, user?.faction);
    this.logger.log(`Manual colony tick for colony ${colonyId} by admin`);
    return { message: `Kolonie-Tick für ${colony.name} (${colonyId}) ausgeführt` };
  }

  /** STU `DoManualSpacecraftTick`: the main tick's spacecraft step for one spacecraft. */
  async runSpacecraftTick(spacecraftId: number): Promise<{ message: string }> {
    const ship = await this.shipRepo.findOne({
      where: { id: spacecraftId },
      relations: SPACECRAFT_TICK_RELATIONS,
    });
    if (!ship) throw new NotFoundException('Spacecraft nicht gefunden');
    await this.processSpacecraftTick(ship);
    this.logger.log(`Manual spacecraft tick for spacecraft ${spacecraftId} by admin`);
    return { message: `Schiffstick für ${ship.name} (${spacecraftId}) ausgeführt` };
  }

  private async processColonyTick(
    colony: Colony,
    userId: number,
    tickNumber: number,
    modifiers?: ColonyBalanceModifiers,
  ) {
    const tickResult = await this.colonyService.processTick(colony, tickNumber, modifiers);
    this.gateway.emitToUser(userId, WsEventType.COLONY_UPDATED, { colonyId: colony.id });
    if (tickResult.events.length > 0) {
      const storageNotifications =
        (await this.userSettings?.getBoolean(userId, 'storage_notification')) ?? true;
      const visibleEvents = storageNotifications
        ? tickResult.events
        : tickResult.events.filter((event) => event.type !== 'STORAGE_FULL');
      const pendingMessages = storageNotifications
        ? tickResult.pendingMessageEvents
        : tickResult.pendingMessageEvents.filter(
            (event) => event.type !== 'STORAGE_FULL',
          );
      if (pendingMessages.length > 0) {
        await this.colonyEventService.createTickEvents(
          colony.id,
          userId,
          pendingMessages,
          tickNumber,
        );
      }
      if (visibleEvents.length > 0) {
        this.gateway.emitToUser(userId, WsEventType.COLONY_TICK_REPORT, {
          colonyId: colony.id,
          tick: tickNumber,
          events: visibleEvents,
        });
      }
    }
    return tickResult;
  }

  private async processSpacecraftTick(ship: Spacecraft): Promise<void> {
    // Escape pods have their own tick (EscapePodService.processTick), like STU skips them as NOONE ships.
    if (isEscapePod(ship)) return;
    await this.spacecraftService.processTick(ship);
    this.gateway.emitToUser(ship.userId, WsEventType.SHIP_MOVED, {
      shipId: ship.id,
      locationId: ship.location?.id ?? null,
      location: resolveSpaceLocation(ship.location),
    });
  }

  async completeAllBuilds(): Promise<{ completed: string }> {
    const past = new Date(Date.now() - 60_000).toISOString();
    const mgr = this.fieldRepo.manager;

    await mgr.query(
      `UPDATE colony_fields SET "buildFinishesAt" = $1 WHERE "isBuilding" = true`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_fields SET "terraformingFinishesAt" = $1 WHERE "terraformingId" IS NOT NULL`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_fields SET "wreckRepairFinishesAt" = $1 WHERE "wreckRepairFinishesAt" IS NOT NULL`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_fields SET "domeFinishesAt" = $1 WHERE "domeFinishesAt" IS NOT NULL`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_fabrication_queue SET "finishesAt" = $1 WHERE status = 'QUEUED'`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_ship_build_queue SET "finishesAt" = $1 WHERE status = 'QUEUED'`,
      [past],
    );
    await mgr.query(
      `UPDATE colony_crew_training_queue SET "finishesAt" = $1 WHERE "finishesAt" IS NOT NULL AND "finishesAt" > NOW()`,
      [past],
    );

    await this.checkBuildingCompletions();
    const tickResult = await this.triggerManualTick();

    this.logger.log('Admin: all builds force-completed');
    return { completed: `tick #${tickResult.tickNumber}` };
  }

  private async startTick(
    tickType: GameTickType,
    tickNumber: number,
  ): Promise<StartedTick> {
    const existing = await this.tickStateRepo.findOne({
      where: { tickType, tickNumber },
    });
    if (existing) {
      return {
        tickState: existing,
        shouldRun: existing.status === GameTickStatus.FAILED,
      };
    }

    let tickState: GameTickState;
    try {
      tickState = await this.tickStateRepo.save(
        this.tickStateRepo.create({
          tickType,
          tickNumber,
          scheduledFor: new Date(tickNumber),
          startedAt: new Date(),
          status: GameTickStatus.STARTED,
          lockKey: `${tickType}:${tickNumber}`,
        }),
      );
    } catch (error) {
      if ((error as { code?: string })?.code !== '23505') throw error;
      const competing = await this.tickStateRepo.findOne({
        where: { tickType, tickNumber },
      });
      if (!competing) throw error;
      return { tickState: competing, shouldRun: false };
    }
    return { tickState, shouldRun: true };
  }

  private async loadIds(repo: Repository<{ id: number }>): Promise<number[]> {
    const rows = await repo.find({
      select: { id: true },
      order: { id: 'ASC' },
    });
    return rows.map((row) => row.id);
  }

  private chunk<T>(items: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  private getMainTickNumber(now: Date): number {
    const previousTick = this.getPreviousMainTickAt(now);
    return previousTick.getTime();
  }

  private isMainTickHourActive(now: Date): boolean {
    const schedule = this.getMainTickScheduleHours();
    const timezone = this.config.get<string>('GAME_TIMEZONE')?.trim();
    return schedule === '*' || schedule.includes(getHourInTimezone(now, timezone));
  }

  private getMainTickScheduleDescription(): string {
    const schedule = this.getMainTickScheduleHours();
    return schedule === '*' ? '*' : schedule.join(',');
  }

  private getPreviousMainTickAt(now: Date): Date {
    const scheduleHours = this.expandMainTickScheduleHours();
    const previousTick = new Date(now);
    previousTick.setMinutes(0, 0, 0);

    const currentHour = previousTick.getHours();
    const previousTickHour = [...scheduleHours]
      .reverse()
      .find((hour) => hour <= currentHour);

    if (previousTickHour == null) {
      previousTick.setDate(previousTick.getDate() - 1);
      previousTick.setHours(scheduleHours[scheduleHours.length - 1], 0, 0, 0);
      return previousTick;
    }

    previousTick.setHours(previousTickHour, 0, 0, 0);
    return previousTick;
  }

  private expandMainTickScheduleHours(): number[] {
    const schedule = this.getMainTickScheduleHours();
    return schedule === '*'
      ? Array.from({ length: 24 }, (_, hour) => hour)
      : schedule;
  }

  private getMainTickScheduleHours(): MainTickSchedule {
    const rawSchedule = this.config
      .get<string>('GAME_MAIN_TICK_SCHEDULE_HOURS')
      ?.trim();
    if (rawSchedule === '*') return '*';

    const parsed = this.parseMainTickScheduleHours(
      rawSchedule || DEFAULT_MAIN_TICK_SCHEDULE_HOURS,
    );
    return parsed.length > 0 ? parsed : DEFAULT_MAIN_TICK_HOURS;
  }

  private parseMainTickScheduleHours(value: string): number[] {
    return [
      ...new Set(
        value
          .split(',')
          .map((entry) => Number(entry.trim()))
          .filter(
            (hour) =>
              Number.isInteger(hour) &&
              Number.isFinite(hour) &&
              hour >= 0 &&
              hour <= 23,
          ),
      ),
    ].sort((a, b) => a - b);
  }

  /** Der Rundenwechsel gehört zum Tickabschluss: beides gelingt oder keines. */
  private async completeMainTick(tickState: GameTickState): Promise<void> {
    const rounds = this.gameRounds;
    if (!rounds) return this.finishTick(tickState, GameTickStatus.COMPLETED);
    await this.tickStateRepo.manager.transaction(async (manager) => {
      await rounds.startNextRound(manager);
      await this.finishTick(
        tickState,
        GameTickStatus.COMPLETED,
        undefined,
        manager.getRepository(GameTickState),
      );
    });
  }

  private async finishTick(
    tickState: GameTickState,
    status: GameTickStatus,
    error?: string,
    repository = this.tickStateRepo,
  ): Promise<void> {
    tickState.status = status;
    tickState.completedAt = new Date();
    tickState.error = error ?? null;
    await repository.save(tickState);
  }
}
