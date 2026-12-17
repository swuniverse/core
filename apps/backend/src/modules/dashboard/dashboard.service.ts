import { PLAYER_SHIPS } from '../spacecraft/escape-pod.service';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { HolonetPost } from '../holonet/entities/holonet-post.entity';
import { GameGateway } from '../websocket/game.gateway';
import { DashboardSnapshot } from './entities/dashboard-snapshot.entity';
import { Message } from '../messaging/entities/message.entity';
import { Research, ResearchStatus } from '../research/entities/research.entity';
import { GameDataService } from '../game-data/game-data.service';
import type {
  DashboardForumTopicDto,
  GlobalHeaderStatusDto,
} from '@swuniverse/shared';
import { AllianceService } from '../alliance/alliance.service';
import { ForumService } from '../alliance/forum.service';
import {
  ColonyShipBuildQueue,
  ColonyShipBuildQueueStatus,
} from '../colony/entities/colony-ship-build-queue.entity';
import { Contact } from '../contacts/entities/contact.entity';
import { ContactMode } from '@swuniverse/shared';
import { UserSettingsReader } from '../settings/user-settings-reader';
import { NON_NPC_USER_WHERE } from '../auth/non-npc-users';
import { calculateColonyBalance, NO_BALANCE_MODIFIERS } from '../colony/colony-balance';
import { ColonyBalanceModifiersLoader } from '../colony/colony-balance-modifiers.loader';

/** STU `GameEnum::USER_ONLINE_PERIOD` and the Maindesk avatar limit. */
const ONLINE_PERIOD_MS = 5 * 60_000;
const ONLINE_PLAYERS_LIMIT = 35;

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Colony) private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(HolonetPost)
    private readonly postRepo: Repository<HolonetPost>,
    @InjectRepository(DashboardSnapshot)
    private readonly snapshotRepo: Repository<DashboardSnapshot>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(Research)
    private readonly researchRepo: Repository<Research>,
    private readonly gateway: GameGateway,
    private readonly gameData: GameDataService,
    private readonly allianceService: AllianceService,
    private readonly forumService: ForumService,
    private readonly modifiersLoader: ColonyBalanceModifiersLoader,
    @InjectRepository(ColonyShipBuildQueue)
    private readonly shipyardQueueRepo: Repository<ColonyShipBuildQueue>,
    @InjectRepository(Contact)
    private readonly contactRepo: Repository<Contact> = {} as Repository<Contact>,
    private readonly settingsReader: UserSettingsReader = {} as UserSettingsReader,
  ) {}

  /**
   * STU Maindesk `randomOnline`: up to 35 players active in the last 5 minutes,
   * visible when they share their online status or list the viewer as a friend.
   */
  async getOnlinePlayers(viewerId: number) {
    const active = await this.userRepo.find({
      where: {
        ...NON_NPC_USER_WHERE,
        id: Not(viewerId),
        lastActiveAt: MoreThan(new Date(Date.now() - ONLINE_PERIOD_MS)),
      },
      select: ['id', 'username', 'faction', 'avatar'],
      order: { lastActiveAt: 'DESC', id: 'ASC' },
    });
    if (active.length === 0) return [];
    const ids = active.map((user) => user.id);
    const [shared, friendOf] = await Promise.all([
      this.settingsReader.getManyBoolean(ids, 'show_online_status'),
      this.contactRepo.find({
        where: { userId: In(ids), contactUserId: viewerId, mode: ContactMode.FRIEND },
        select: ['userId'],
      }),
    ]);
    const friends = new Set(friendOf.map((contact) => contact.userId));
    return active
      .filter((user) => shared.get(user.id) || friends.has(user.id))
      .slice(0, ONLINE_PLAYERS_LIMIT)
      .map(({ id, username, faction, avatar }) => ({ id, username, faction, avatar }));
  }

  /** Latest forum topics of the player's alliance; empty without membership. */
  getForumTopics(userId: number): Promise<DashboardForumTopicDto[]> {
    return this.forumService.listRecentTopics(userId);
  }

  async getHeader(userId: number): Promise<GlobalHeaderStatusDto> {
    const [user, colonies, messages, system, research, queued, alliance] =
      await Promise.all([
      this.userRepo.findOneByOrFail({ id: userId }),
      this.colonyRepo.find({
        where: { userId, isAbandoned: false },
        relations: {
          fields: true,
          changeable: true,
          celestialObject: true,
          starSystem: true,
        },
        order: { id: 'ASC' },
      }),
      this.messageRepo.count({
        where: {
          recipientId: userId,
          isRead: false,
          isSystem: false,
          deletedByRecipient: false,
        },
      }),
      this.messageRepo.count({
        where: {
          recipientId: userId,
          isRead: false,
          isSystem: true,
          deletedByRecipient: false,
        },
      }),
      this.researchRepo.findOne({
        where: { userId, status: ResearchStatus.IN_PROGRESS },
        order: { id: 'ASC' },
      }),
      this.researchRepo.findOne({
        where: { userId, status: ResearchStatus.QUEUED },
        order: { queuePosition: 'ASC' },
      }),
      this.allianceService.getRef(userId),
    ]);
    const tech = research ? this.gameData.getTech(research.techId) : undefined;
    const commodityId = tech?.mappedCommodityId ?? tech?.commodityId ?? null;
    const modifiers =
      commodityId == null ? NO_BALANCE_MODIFIERS : await this.modifiersLoader.boostsForUser(userId);
    const productionPerTick =
      commodityId == null
        ? 0
        : colonies.reduce((total, colony) => {
            const production =
              calculateColonyBalance(this.gameData, colony, modifiers).productionDelta.get(
                commodityId,
              ) ?? 0;
            return total + Math.max(0, production);
          }, 0);
    const queuedTech = queued ? this.gameData.getTech(queued.techId) : undefined;
    const pointsRequired = research
      ? Math.max(
          research.progress,
          research.progress + (research.remainingPoints ?? 0),
        )
      : 0;
    return {
      user: {
        id: user.id,
        name: user.displayName || user.username,
        faction: user.faction,
        prestige: user.prestige,
      },
      alliance,
      notifications: { messages, system },
      research: research
        ? {
            techId: research.techId,
            imageId: research.techId,
            name: tech?.name ?? `Forschung #${research.techId}`,
            commodityId,
            progress: research.progress,
            pointsRequired,
            productionPerTick,
            queuedCount: queued ? 1 : 0,
            nextQueuedName: queued
              ? (queuedTech?.name ?? `Forschung #${queued.techId}`)
              : null,
            blockedReason: research.blockedReason,
          }
        : null,
      colonies: colonies.map((colony) => ({
        id: colony.id,
        name: colony.name,
        energy: colony.energy,
        energyMax: colony.energyMax,
        storageUsed: colony.storageUsed,
        storageMax: colony.storageMax,
        colonyClassId: colony.colonyClassId,
        systemPosition: { x: colony.posX, y: colony.posY },
        starSystem: {
          name: colony.starSystem.name,
          x: colony.starSystem.cx,
          y: colony.starSystem.cy,
        },
        celestialObject: colony.celestialObject
          ? {
              classId: colony.celestialObject.classId,
              name: colony.celestialObject.name,
              objectType: colony.celestialObject.objectType,
            }
          : null,
      })),
    };
  }

  async recordSnapshot(): Promise<DashboardSnapshot> {
    const [
      playerCount,
      colonyCount,
      shipCount,
      holonetPostCount,
    ] = await Promise.all([
      this.userRepo.count(),
      this.colonyRepo.count({ where: { isAbandoned: false } }),
      this.shipRepo.count(PLAYER_SHIPS),
      this.postRepo.count({ where: { deletedAt: IsNull() } }),
    ]);
    const snapshot = this.snapshotRepo.create({
      playerCount,
      activePlayerCount: this.gateway.onlineUserIds.length,
      colonyCount,
      shipCount,
      holonetPostCount,
    });
    return this.snapshotRepo.save(snapshot);
  }

  async getShipyardProcesses(userId: number) {
    const queues = await this.shipyardQueueRepo.find({
      where: [
        { userId, status: ColonyShipBuildQueueStatus.QUEUED },
        { userId, status: ColonyShipBuildQueueStatus.PAUSED },
      ],
      relations: { colony: true, shipClass: true, spacecraft: true },
      order: { finishesAt: 'ASC', id: 'ASC' },
    });

    return queues.map((queue) => ({
      id: queue.id,
      mode: queue.mode,
      label: queue.spacecraft?.name ?? queue.shipClass.name,
      colonyId: queue.colonyId,
      colonyName: queue.colony?.name ?? queue.station?.name ?? null,
      finishesAt: queue.finishesAt.toISOString(),
      paused: queue.stoppedAt !== null,
    }));
  }

  async getOperations(userId: number) {
    const [colonies, ships, universe, snapshots] = await Promise.all([
      this.colonyRepo.find({
        where: { userId, isAbandoned: false },
        select: [
          'id',
          'name',
          'energy',
          'energyMax',
          'storageUsed',
          'storageMax',
        ],
      }),
      this.shipRepo.find({
        where: { userId },
        select: [
          'id',
          'name',
          'status',
          'alertState',
          'hull',
          'hullMax',
        ],
      }),
      Promise.all([
        this.userRepo.count(),
        this.colonyRepo.count({ where: { isAbandoned: false } }),
        this.shipRepo.count(PLAYER_SHIPS),
      ]),
      this.snapshotRepo.find({ order: { recordedAt: 'DESC' }, take: 1 }),
    ]);
    const attention = ships
      .filter(
        (ship) =>
          ship.alertState === 'RED' ||
          (ship.hullMax > 0 && ship.hull < ship.hullMax * 0.25),
      )
      .map((ship) => ({
        id: `ship-${ship.id}`,
        severity: ship.alertState === 'RED' ? 'CRITICAL' : 'WARNING',
        title: ship.name,
        detail:
          ship.alertState === 'RED'
            ? 'Alarmstufe Rot'
            : 'Niedrige Hüllenintegrität',
        linkTo: `/spacecraft/${ship.id}`,
      }));
    return {
      attention,
      fleet: ships,
      colonies,
      universe: {
        settlers: universe[0],
        colonies: universe[1],
        ships: universe[2],
      },
      latestSnapshot: snapshots[0] ?? null,
    };
  }

  async getSnapshots(period = 1) {
    const take = period === 7 ? 168 : period === 30 ? 720 : 48;
    return this.snapshotRepo.find({ order: { recordedAt: 'DESC' }, take });
  }
}
