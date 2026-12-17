import { NO_BALANCE_MODIFIERS } from '../colony/colony-balance';
jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftStatus: { IN_FLIGHT: 'IN_FLIGHT' },
}));
jest.mock('../holonet/entities/holonet-post.entity', () => ({
  HolonetPost: class HolonetPost {},
}));
jest.mock('../messaging/entities/message.entity', () => ({
  Message: class Message {},
}));
jest.mock('../research/entities/research.entity', () => ({
  Research: class Research {},
  ResearchStatus: { IN_PROGRESS: 'IN_PROGRESS' },
}));
jest.mock('../colony/entities/colony-ship-build-queue.entity', () => ({
  ColonyShipBuildQueue: class ColonyShipBuildQueue {},
  ColonyShipBuildQueueMode: {
    BUILD: 'BUILD',
    REPAIR: 'REPAIR',
    RETROFIT: 'RETROFIT',
  },
  ColonyShipBuildQueueStatus: {
    QUEUED: 'QUEUED',
    PAUSED: 'PAUSED',
  },
}));

jest.mock('../alliance/alliance.service', () => ({
  AllianceService: class AllianceService {},
}));

jest.mock('../alliance/forum.service', () => ({
  ForumService: class ForumService {},
}));

jest.mock('../contacts/entities/contact.entity', () => ({
  Contact: class Contact {},
}));

jest.mock('../settings/user-settings-reader', () => ({
  UserSettingsReader: class UserSettingsReader {},
}));

import { MoreThan, Not } from 'typeorm';
import { ContactMode } from '@swuniverse/shared';
import { DashboardService } from './dashboard.service';

describe('DashboardService online players', () => {
  const build = (
    users: Array<{ id: number }>,
    hidden: number[],
    friendOwners: number[],
  ) => {
    const userRepo = {
      find: jest.fn(async () =>
        users.map((user) => ({
          ...user,
          username: `p${user.id}`,
          faction: 'REBEL_ALLIANCE',
          avatar: null,
          email: 'secret',
        })),
      ),
    };
    const contactRepo = {
      find: jest.fn(async () => friendOwners.map((userId) => ({ userId }))),
    };
    const settingsReader = {
      getManyBoolean: jest.fn(
        async (ids: number[]) => new Map(ids.map((id) => [id, !hidden.includes(id)])),
      ),
    };
    const unused = {} as never;
    const service = new DashboardService(
      userRepo as never,
      unused, unused, unused, unused, unused, unused,
      unused, unused, unused, unused, unused, unused,
      contactRepo as never,
      settingsReader as never,
    );
    return { service, userRepo, contactRepo, settingsReader };
  };

  it('queries non-NPC players active in the last 5 minutes except the viewer, newest first', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T12:00:00Z'));
    const { service, userRepo } = build([], [], []);

    await expect(service.getOnlinePlayers(4)).resolves.toEqual([]);

    expect(userRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isNpc: false,
          id: Not(4),
          lastActiveAt: MoreThan(new Date('2026-12-01T11:55:00Z')),
        },
        order: { lastActiveAt: 'DESC', id: 'ASC' },
      }),
    );
    jest.useRealTimers();
  });

  it('shows players sharing their status or listing the viewer as friend, at most 35', async () => {
    const users = Array.from({ length: 40 }, (_, index) => ({ id: index + 10 }));
    // 10 and 11 hide their status; only 11 lists the viewer as friend.
    const { service, contactRepo } = build(users, [10, 11], [11]);

    const result = await service.getOnlinePlayers(4);

    expect(result).toHaveLength(35);
    expect(result[0]).toEqual({ id: 11, username: 'p11', faction: 'REBEL_ALLIANCE', avatar: null });
    expect(result.map((player) => player.id)).not.toContain(10);
    expect(result.at(-1)?.id).toBe(45);
    expect(contactRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ contactUserId: 4, mode: ContactMode.FRIEND }),
      }),
    );
  });
});

describe('DashboardService header', () => {
  it('separates personal and system messages in one compact response', async () => {
    const userRepo = {
      findOneByOrFail: jest.fn(async () => ({
        id: 4,
        username: 'nuriud',
        displayName: 'Nuriud',
        faction: 'REBEL_ALLIANCE',
        prestige: 385,
        avatar: 'data:image/png;base64,QQ==',
      })),
    };
    const colonyRepo = {
      find: jest.fn(async () => [
        {
          id: 9,
          name: 'Alpha',
          posX: 4,
          posY: 7,
          starSystem: { name: 'Alderaan', cx: 12, cy: 34 },
          fields: [{ id: 1, buildingId: 12, isBuilding: false, isActive: true }],
        },
      ]),
    };
    const messageRepo = {
      count: jest.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(1),
    };
    const researchRepo = {
      findOne: jest.fn(async (options: { where: { status: string } }) =>
        options.where.status === 'IN_PROGRESS'
          ? {
              techId: 7,
              progress: 40,
              remainingPoints: 60,
              blockedReason: null,
            }
          : { techId: 8, queuePosition: 1 },
      ),
    };
    const service = new DashboardService(
      userRepo as never,
      colonyRepo as never,
      {} as never,
      {} as never,
      {} as never,
      messageRepo as never,
      researchRepo as never,
      {} as never,
      {
        getTech: jest.fn((id: number) =>
          id === 7
            ? { name: 'Hyperraumtheorie', mappedCommodityId: 800000343 }
            : { name: 'Sprungnavigation' },
        ),
        // Kunststoffwerk: +4 Kunststoff, -3 Chemikalien.
        getBuilding: () => ({
          id: 12,
          epsProc: 0,
          bonuses: { storage: 0, energy: 0 },
          production: [{ commodityId: 800000343, amount: 4 }, { commodityId: 800000336, amount: -3 }],
        }),
        getBuildingFunctions: () => [],
        getCommodity: (id: number) => ({ id, isSaveable: true }),
        getColonyClass: () => undefined,
      } as never,
      { getRef: jest.fn(async () => null) } as never,
      {} as never,
      // Start-Boost Faktor 1,5 → 6 Kunststoff; die Anzeige zeigt die gebuchte Produktion.
      { boostsForUser: jest.fn(async () => ({ ...NO_BALANCE_MODIFIERS, productionBoost: { factor: 1.5 } })) } as never,
      {} as never,
    );

    const header = await service.getHeader(4);
    // Polled every minute; the avatar is a data URL of up to 350 kB.
    expect(JSON.stringify(header)).not.toContain('data:image');
    expect(header).toMatchObject({
      user: { name: 'Nuriud', prestige: 385 },
      alliance: null,
      notifications: { messages: 3, system: 1 },
      research: {
        techId: 7,
        imageId: 7,
        name: 'Hyperraumtheorie',
        commodityId: 800000343,
        progress: 40,
        pointsRequired: 100,
        productionPerTick: 6,
        queuedCount: 1,
        nextQueuedName: 'Sprungnavigation',
      },
      colonies: [
        {
          id: 9,
          name: 'Alpha',
          systemPosition: { x: 4, y: 7 },
          starSystem: { name: 'Alderaan', x: 12, y: 34 },
        },
      ],
    });
    expect(messageRepo.count).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ isSystem: false }),
      }),
    );
    expect(messageRepo.count).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({ isSystem: true }),
      }),
    );
  });

  it('includes the player’s alliance reference', async () => {
    const alliance = { id: 3, name: 'Rogue Squadron', color: '#ff0000' };
    const allianceService = { getRef: jest.fn(async () => alliance) };
    const service = new DashboardService(
      {
        findOneByOrFail: jest.fn(async () => ({
          id: 4,
          username: 'nuriud',
          displayName: null,
          faction: 'REBEL_ALLIANCE',
          prestige: 0,
          avatar: null,
        })),
      } as never,
      { find: jest.fn(async () => []) } as never,
      {} as never,
      {} as never,
      {} as never,
      { count: jest.fn(async () => 0) } as never,
      { findOne: jest.fn(async () => null) } as never,
      {} as never,
      { getTech: jest.fn() } as never,
      allianceService as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(service.getHeader(4)).resolves.toMatchObject({ alliance });
    expect(allianceService.getRef).toHaveBeenCalledWith(4);
  });
});

describe('DashboardService shipyard processes', () => {
  it('returns active build, repair, and retrofit queues for the player', async () => {
    const queueRepo = {
      find: jest.fn(async () => [
        {
          id: 1,
          mode: 'BUILD',
          name: 'Phoenix',
          finishesAt: new Date('2026-10-24T12:00:00.000Z'),
          stoppedAt: null,
          colony: { id: 7, name: 'Yavin' },
          shipClass: { name: 'CR90-Korvette' },
          spacecraft: null,
        },
        {
          id: 2,
          mode: 'REPAIR',
          name: 'Renegade',
          finishesAt: new Date('2026-10-24T13:00:00.000Z'),
          stoppedAt: null,
          colony: { id: 7, name: 'Yavin' },
          shipClass: { name: 'X-Flügler' },
          spacecraft: { name: 'Renegade' },
        },
        {
          id: 3,
          mode: 'RETROFIT',
          name: 'Hope',
          finishesAt: new Date('2026-10-24T14:00:00.000Z'),
          stoppedAt: new Date('2026-10-23T14:00:00.000Z'),
          colony: { id: 8, name: 'Hoth' },
          shipClass: { name: 'Nebulon-B' },
          spacecraft: { name: 'Hope' },
        },
      ]),
    };
    const service = new DashboardService(
      ...(Array(12).fill({}) as [never, never, never, never, never, never, never, never, never, never, never, never]),
      queueRepo as never,
    );

    await expect(service.getShipyardProcesses(4)).resolves.toEqual([
      expect.objectContaining({ mode: 'BUILD', label: 'CR90-Korvette', colonyName: 'Yavin' }),
      expect.objectContaining({ mode: 'REPAIR', label: 'Renegade', colonyName: 'Yavin' }),
      expect.objectContaining({ mode: 'RETROFIT', label: 'Hope', colonyName: 'Hoth', paused: true }),
    ]);
    expect(queueRepo.find).toHaveBeenCalledWith(expect.objectContaining({
      where: [
        expect.objectContaining({ userId: 4, status: 'QUEUED' }),
        expect.objectContaining({ userId: 4, status: 'PAUSED' }),
      ],
      relations: { colony: true, shipClass: true, spacecraft: true },
    }));
  });
});

describe('DashboardService forum topics', () => {
  it('delegates to the forum service for the requesting player', async () => {
    const topics = [
      {
        topicId: 7,
        title: 'Plan',
        boardId: 2,
        boardName: 'Allgemein',
        allianceId: 1,
        lastActivityAt: '2026-10-09T10:00:00.000Z',
        linkTo: '/alliances/1/forum/topics/7',
      },
    ];
    const forum = { listRecentTopics: jest.fn(async () => topics) };
    const service = new DashboardService(
      ...(Array(10).fill({}) as [never, never, never, never, never, never, never, never, never, never]),
      forum as never,
      {} as never,
      {} as never,
    );
    await expect(service.getForumTopics(4)).resolves.toEqual(topics);
    expect(forum.listRecentTopics).toHaveBeenCalledWith(4);
  });
});
