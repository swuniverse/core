import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  type OnModuleInit,
} from '@nestjs/common';
import { registerHuttenPointsGranter } from '../trade/prisoner-offer.hook';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { WsEventType } from '@swuniverse/shared';
import { Layer } from '../starmap/entities/layer.entity';
import { PrestigeService } from '../prestige/prestige.service';
import { MessagingService } from '../messaging/messaging.service';
import { OrderBroadcastService } from '../order-broadcast/order-broadcast.service';
import { GameGateway } from '../websocket/game.gateway';
import { berlinDay } from '../anomaly/seasonal-calendar';
import { LotteryTicket } from '../trade/entities/lottery-ticket.entity';
import { lotteryPeriod } from '../trade/lottery-free-play';
import {
  HuttenDailyAssignment,
  type HuttenAssignmentParams,
  type HuttenAssignmentStatus,
} from './entities/hutten-daily-assignment.entity';
import { HuttenDailyDraw } from './entities/hutten-daily-draw.entity';
import { HuttenDailyPoints } from './entities/hutten-daily-points.entity';
import { HuttenDailyClock } from './hutten-daily.clock';
import { activePrimaryEvent } from './hutten-daily.events';
import {
  formatDescription,
  formatEffectLines,
  nextDrawAfter,
  pickDailyMission,
  resolveReward,
  rollInt,
  type Random,
} from './hutten-daily.logic';
import {
  HUTTEN_ACTIVE_POOL,
  HUTTEN_DAILY_POOL,
  type HuttenMissionDef,
} from './hutten-daily.pool';
import { HUTTEN_SCENARIOS, type HuttenScenarioPort } from './hutten-daily.scenarios';

export type HuttenDailyState = 'NONE' | HuttenAssignmentStatus;

export interface HuttenDailyDto {
  state: HuttenDailyState;
  missionKey: string | null;
  title: string | null;
  description: string | null;
  /** Gelbe Effektzeilen des Popups. */
  effectLines: string[];
  /** Ende der Frist (nächste Ziehung), ISO. Null ohne Auftrag. */
  expiresAt: string | null;
  /** Aktuelle Zeit des Servers für diesen Auftrag (im Test ggf. simuliert), ISO. */
  serverNow: string;
  /** Hutten-Punkte des Spielers (einer pro erfülltem Auftrag). */
  huttenPoints: number;
  /** Punkte bis zum nächsten Freispiel Sabacc (1 bis 10). */
  pointsToFreePlay: number;
}

/** Je so viele Hutten-Punkte gibt es ein Freispiel Sabacc. */
export const POINTS_PER_FREE_PLAY = 10;

export const HUTTEN_DAILY_RANDOM = 'HUTTEN_DAILY_RANDOM';

/** Order 66 des Hutten, wenn ein Freispiel Sabacc gutgeschrieben wird. */
export const FREE_PLAY_MESSAGE =
  'Für deinen unermüdlichen Einsatz, lade ich dich zu einer Runde Sabacc auf meine Kosten ein.';
const HUTT_CARTEL_NPC_KEY = 'HUTT_CARTEL';

const NO_MISSION: Omit<HuttenDailyDto, 'huttenPoints' | 'pointsToFreePlay' | 'serverNow'> = {
  state: 'NONE',
  missionKey: null,
  title: null,
  description: null,
  effectLines: [],
  expiresAt: null,
};

function pointsToFreePlay(points: number): number {
  return POINTS_PER_FREE_PLAY - (points % POINTS_PER_FREE_PLAY);
}

function missionByKey(key: string): HuttenMissionDef | undefined {
  return HUTTEN_DAILY_POOL.find((mission) => mission.key === key);
}

@Injectable()
export class HuttenDailyService implements OnModuleInit {
  onModuleInit(): void {
    registerHuttenPointsGranter((userId, count) => this.grantHuttenPoints(userId, count));
  }

  constructor(
    @InjectRepository(HuttenDailyDraw)
    private readonly draws: Repository<HuttenDailyDraw>,
    @InjectRepository(HuttenDailyAssignment)
    private readonly assignments: Repository<HuttenDailyAssignment>,
    @InjectRepository(Layer)
    private readonly layers: Repository<Layer>,
    @InjectRepository(HuttenDailyPoints)
    private readonly points: Repository<HuttenDailyPoints>,
    @InjectRepository(LotteryTicket)
    private readonly tickets: Repository<LotteryTicket>,
    private readonly prestige: PrestigeService,
    private readonly gateway: GameGateway,
    private readonly config: ConfigService,
    private readonly orders: OrderBroadcastService,
    private readonly messaging: MessagingService,
    private readonly clock: HuttenDailyClock,
    @Optional()
    @Inject(HUTTEN_SCENARIOS)
    private readonly scenarios: HuttenScenarioPort | undefined,
    @Optional()
    @Inject(HUTTEN_DAILY_RANDOM)
    private readonly random: Random = Math.random,
  ) {}

  private seasonalEnabled(): boolean {
    return this.config.get('SEASONAL_ANOMALIES_ENABLED') !== 'false';
  }

  /** Die laufende Tagesziehung, sofern ihre Frist noch nicht abgelaufen ist. */
  private async currentDraw(now: Date): Promise<HuttenDailyDraw | null> {
    const draw = await this.draws.findOne({ where: {}, order: { id: 'DESC' } });
    return draw && draw.expiresAt.getTime() > now.getTime() ? draw : null;
  }

  /**
   * Der Auftrag für diesen Spieler. Beim ersten Ansehen wird der Auftrag mit einem eigenen zufälligen
   * Sektor angelegt (Status OFFERED), damit der genannte Sektor stabil bleibt.
   */
  async current(userId: number, now = this.clock.now()): Promise<HuttenDailyDto> {
    const draw = await this.currentDraw(now);
    const mission = draw ? missionByKey(draw.missionKey) : undefined;
    if (!draw || !mission)
      return {
        ...NO_MISSION,
        serverNow: now.toISOString(),
        ...(await this.pointsDto(userId)),
      };
    const assignment = await this.ensureAssignment(userId, draw, mission);
    return this.toDto(draw, mission, assignment, now, await this.pointsDto(userId));
  }

  private async pointsDto(
    userId: number,
  ): Promise<Pick<HuttenDailyDto, 'huttenPoints' | 'pointsToFreePlay'>> {
    const row = await this.points.findOneBy({ userId });
    const total = row?.points ?? 0;
    return { huttenPoints: total, pointsToFreePlay: pointsToFreePlay(total) };
  }

  async accept(userId: number, now = this.clock.now()): Promise<HuttenDailyDto> {
    const { draw, mission, assignment } = await this.load(userId, now);
    if (assignment.status !== 'OFFERED')
      throw new ConflictException('Der Auftrag wurde bereits beantwortet');
    const params: HuttenAssignmentParams = { ...assignment.params };
    if (mission.scenario.type === 'distress-signal')
      params.stages = rollInt(
        mission.scenario.hintStages.min,
        mission.scenario.hintStages.max,
        this.random,
      );
    assignment.params = params;
    // Das Szenario legt Trümmerfelder, Schiffe usw. an; schlägt es fehl, bleibt der Auftrag unbeantwortet.
    const extra = await this.scenarios?.start(assignment, mission, now, draw.expiresAt);
    assignment.params = { ...params, ...extra };
    assignment.status = 'ACCEPTED';
    assignment.acceptedAt = now;
    await this.assignments.save(assignment);
    return this.toDto(draw, mission, assignment, now, await this.pointsDto(userId));
  }

  /** Ablehnen zählt nicht als Scheitern. */
  async decline(userId: number, now = this.clock.now()): Promise<HuttenDailyDto> {
    const { draw, mission, assignment } = await this.load(userId, now);
    if (assignment.status !== 'OFFERED')
      throw new ConflictException('Der Auftrag wurde bereits beantwortet');
    assignment.status = 'DECLINED';
    assignment.finishedAt = now;
    await this.assignments.save(assignment);
    return this.toDto(draw, mission, assignment, now, await this.pointsDto(userId));
  }

  /**
   * Für die Szenarien (später): Erfolg meldet die Belohnung. Gebucht werden Ansehen und ein Hutten-Punkt
   * (je 10 Punkte ein Freispiel Sabacc); Credits kommen mit dem Roost-Deal (siehe DESIGN.md).
   */
  async complete(userId: number, now = this.clock.now()): Promise<void> {
    const { assignment } = await this.load(userId, now);
    await this.completeAssignment(assignment.id, now);
  }

  /** Erfüllt genau diesen Auftrag, unabhängig davon, welche Ziehung gerade die aktuelle ist. */
  async completeAssignment(
    assignmentId: number,
    now = this.clock.now(),
  ): Promise<void> {
    const assignment = await this.assignments.findOneBy({ id: assignmentId });
    if (!assignment || assignment.status !== 'ACCEPTED') return;
    const mission = missionByKey(assignment.missionKey);
    if (!mission) return;
    const userId = assignment.userId;
    assignment.status = 'COMPLETED';
    assignment.finishedAt = now;
    await this.assignments.save(assignment);
    const reward = resolveReward(mission, assignment.params.stages);
    await this.prestige.change(
      userId,
      reward.prestige,
      `Auftrag des Hutten erfüllt: ${mission.title}`,
    );
    await this.awardHuttenPoint(userId, now);
    await this.messaging.sendSystem(
      userId,
      `Hutten Auftrag ${mission.title} erfolgreich abgeschlossen`,
      `hutten-daily:${assignment.id}:completed`,
    );
    await this.scenarios?.cleanup(assignment, mission);
  }

  /** Ein Hutten-Punkt; jeder zehnte Punkt schreibt ein freies Sabacc-Los des laufenden Monats gut. */
  private awardHuttenPoint(userId: number, now: Date): Promise<void> {
    return this.grantHuttenPoints(userId, 1, now);
  }

  /** Hutten-Punkte aus beliebiger Quelle (auch Gefangenen-Übergabe); je volle 10 Punkte ein freies Sabacc-Los. */
  async grantHuttenPoints(userId: number, count: number, now: Date = this.clock.now()): Promise<void> {
    const row =
      (await this.points.findOneBy({ userId })) ??
      this.points.create({ userId, points: 0, freePlays: 0 });
    const freePlays =
      Math.floor((row.points + count) / POINTS_PER_FREE_PLAY) -
      Math.floor(row.points / POINTS_PER_FREE_PLAY);
    row.points += count;
    row.freePlays += freePlays;
    for (let i = 0; i < freePlays; i += 1)
      await this.tickets.insert({
        userId,
        period: lotteryPeriod(now),
        isWinner: null,
      });
    await this.points.save(row);
    if (freePlays > 0)
      await this.orders.send(FREE_PLAY_MESSAGE, userId, null, HUTT_CARTEL_NPC_KEY);
  }

  /** Für die Szenarien: Scheitern kostet Ansehen (der aktuelle Auftrag des Spielers). */
  async fail(userId: number, now = this.clock.now()): Promise<void> {
    const { assignment } = await this.load(userId, now);
    await this.failAssignment(assignment.id, now);
  }

  /** Lässt genau diesen angenommenen Auftrag scheitern, unabhängig davon, welche Ziehung gerade die aktuelle ist. */
  async failAssignment(assignmentId: number, now = this.clock.now()): Promise<void> {
    const assignment = await this.assignments.findOneBy({ id: assignmentId });
    if (!assignment || assignment.status !== 'ACCEPTED') return;
    const mission = missionByKey(assignment.missionKey);
    if (!mission) return;
    await this.markFailed(assignment, mission, now);
  }

  private async markFailed(
    assignment: HuttenDailyAssignment,
    mission: HuttenMissionDef,
    now: Date,
  ): Promise<void> {
    assignment.status = 'FAILED';
    assignment.finishedAt = now;
    await this.assignments.save(assignment);
    await this.prestige.change(
      assignment.userId,
      mission.failurePrestige,
      `Auftrag des Hutten gescheitert: ${mission.title}`,
    );
    await this.messaging.sendSystem(
      assignment.userId,
      `Hutten Auftrag ${mission.title} gescheitert (${mission.failurePrestige} Ansehen)`,
      `hutten-daily:${assignment.id}:failed`,
    );
    await this.scenarios?.cleanup(assignment, mission);
  }

  /**
   * Wird im Wartungstick (03:00) aufgerufen. Beendet abgelaufene Aufträge und zieht den neuen.
   * Läuft ein primäres Event (Weihnachten, Ostern), wird nicht gezogen und offene Aufträge enden
   * ohne Strafe ("soft finish").
   */
  async runDaily(now = this.clock.now()): Promise<string> {
    const eventActive =
      activePrimaryEvent(now, this.seasonalEnabled()) !== null;
    const finished = await this.finishExpired(now, eventActive);
    if (eventActive)
      return `kein neuer Auftrag (Saison-Event aktiv), ${finished} beendet`;
    const drawn = await this.draw(now);
    return drawn
      ? `Auftrag ${drawn.missionKey} gezogen, ${finished} beendet`
      : `Tagesziehung existiert bereits, ${finished} beendet`;
  }

  /** Zieht den Auftrag des Tages (einmal pro Berlin-Tag). Mit `force` ersetzt er die heutige Ziehung. */
  async draw(
    now: Date,
    options: { force?: boolean; missionKey?: string } = {},
  ): Promise<HuttenDailyDraw | null> {
    const drawDay = berlinDay(now);
    const existing = await this.draws.findOneBy({ drawDay });
    if (existing && !options.force) return null;
    let mission: HuttenMissionDef;
    if (options.missionKey) {
      const named = missionByKey(options.missionKey);
      if (!named) throw new NotFoundException('Unbekannter Auftrag');
      mission = named;
    } else {
      mission = pickDailyMission(HUTTEN_ACTIVE_POOL, this.random);
    }
    if (existing) await this.draws.delete({ id: existing.id });
    const saved = await this.draws.save(
      this.draws.create({
        drawDay,
        missionKey: mission.key,
        expiresAt: nextDrawAfter(now),
      }),
    );
    this.gateway.emitToAll(WsEventType.HUTTEN_DAILY_UPDATED, {});
    return saved;
  }

  /**
   * Aufträge abgelaufener Ziehungen: angenommene scheitern (mit -50 Ansehen), bei laufendem Event enden
   * sie ohne Strafe; unbeantwortete verfallen still.
   */
  private async finishExpired(now: Date, eventActive: boolean): Promise<number> {
    const expired = await this.draws.find({
      where: { expiresAt: LessThanOrEqual(now) },
    });
    let count = 0;
    for (const draw of expired) {
      const open = await this.assignments.find({
        where: [
          { drawId: draw.id, status: 'OFFERED' },
          { drawId: draw.id, status: 'ACCEPTED' },
        ],
      });
      for (const assignment of open) {
        const mission = missionByKey(assignment.missionKey);
        if (assignment.status === 'ACCEPTED' && mission && !eventActive) {
          await this.markFailed(assignment, mission, now);
        } else {
          assignment.status = 'EXPIRED';
          assignment.finishedAt = now;
          await this.assignments.save(assignment);
          if (mission) await this.scenarios?.cleanup(assignment, mission);
        }
        count += 1;
      }
    }
    if (count > 0) this.gateway.emitToAll(WsEventType.HUTTEN_DAILY_UPDATED, {});
    return count;
  }

  private async load(userId: number, now: Date) {
    const draw = await this.currentDraw(now);
    if (!draw) throw new BadRequestException('Heute gibt es keinen Auftrag');
    const mission = missionByKey(draw.missionKey);
    if (!mission) throw new NotFoundException('Unbekannter Auftrag');
    const assignment = await this.ensureAssignment(userId, draw, mission);
    return { draw, mission, assignment };
  }

  private async ensureAssignment(
    userId: number,
    draw: HuttenDailyDraw,
    mission: HuttenMissionDef,
  ): Promise<HuttenDailyAssignment> {
    const found = await this.assignments.findOneBy({ userId, drawId: draw.id });
    if (found) return found;
    const params: HuttenAssignmentParams = {};
    const sector = (await this.scenarios?.pickSector?.(userId, mission)) ?? (await this.pickSector());
    if (sector) params.sector = sector;
    await this.assignments
      .createQueryBuilder()
      .insert()
      .values({
        userId,
        drawId: draw.id,
        missionKey: mission.key,
        status: 'OFFERED',
        params,
      })
      .orIgnore()
      .execute();
    return this.assignments.findOneByOrFail({ userId, drawId: draw.id });
  }

  /**
   * Zufälliger Sektor auf einer spielbaren Ebene (nicht versteckt, keine Noobzone).
   * Das Raster ist das der Karte: Sektorgröße `layer.sectorSize` (12x12 Felder), Nummer ab 1.
   */
  private async pickSector(): Promise<HuttenAssignmentParams['sector'] | null> {
    const layers = await this.layers.find({
      where: { isHidden: false, isNoobzone: false },
      order: { id: 'ASC' },
    });
    if (layers.length === 0) return null;
    const layer = layers[Math.floor(this.random() * layers.length)];
    const columns = Math.max(1, Math.ceil(layer.width / layer.sectorSize));
    const rows = Math.max(1, Math.ceil(layer.height / layer.sectorSize));
    const sectorX = rollInt(0, columns - 1, this.random);
    const sectorY = rollInt(0, rows - 1, this.random);
    // Nummerierung wie in der Karte: zeilenweise von links oben, ab 1 (4x4 Sektoren: 1 bis 16).
    return {
      layerId: layer.id,
      sectorX,
      sectorY,
      number: sectorY * columns + sectorX + 1,
    };
  }

  private toDto(
    draw: HuttenDailyDraw,
    mission: HuttenMissionDef,
    assignment: HuttenDailyAssignment,
    now: Date,
    points: Pick<HuttenDailyDto, 'huttenPoints' | 'pointsToFreePlay'>,
  ): HuttenDailyDto {
    return {
      state: assignment.status,
      missionKey: mission.key,
      title: mission.title,
      description: formatDescription(
        mission,
        String(assignment.params.sector?.number ?? '?'),
      ),
      effectLines: formatEffectLines(mission, assignment.params.stages),
      expiresAt: draw.expiresAt.toISOString(),
      serverNow: now.toISOString(),
      ...points,
    };
  }
}
