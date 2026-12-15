import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomInt } from 'node:crypto';
import { DataSource, IsNull, LessThanOrEqual, MoreThan, MoreThanOrEqual, type EntityManager } from 'typeorm';
import { droidPortraitUrl, isAlternativeDroidPortrait, type TradeDroidMarketDto } from '@swuniverse/shared';
import { User } from '../auth/user.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { GameDataService } from '../game-data/game-data.service';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService } from '../messaging/messaging.service';
import { PrestigeService } from '../prestige/prestige.service';
import { CREW_RANKS, CrewRank } from '../spacecraft/crew-expertise';
import { CREW_POSITION_ORDER } from '../spacecraft/crew-positions';
import { loadCrewRankNames } from '../spacecraft/crew-rank-names';
import { createDroidCrew } from '../spacecraft/droid-crew';
import { CrewSkill } from '../spacecraft/entities/crew-skill.entity';
import { DEFAULT_GAME_TIMEZONE, getCalendarDateNumber, getHourInTimezone, type MaintenanceHandler } from '../tick/maintenance.service';
import { DroidAuction } from './entities/droid-auction.entity';
import { TradeAccountStorage } from './entities/trade-account-storage.entity';
import type { TradePost } from './entities/trade-post.entity';
import { HUTT_LICENSE_REQUIRED, hasLicense, huttPost } from './trade-deal.service';
import { returnStake, takeStake, type StakeCurrency } from './trade-stake';

const NOT_AVAILABLE = 'Die Auktion ist nicht mehr verfügbar';
const HOUR_MS = 3_600_000;
/** How long sold droids stay listed. */
const HISTORY_DAYS = 14;
const MIN_AUCTIONS = 3;
const MAX_AUCTIONS = 7;

type Stage = 1 | 2 | 3 | 4;

/** STU `OrionSlaveTrade::STAGE_COMMODITIES`; the commodity ids are the same here. */
const STAGE_COMMODITIES: Record<Stage, readonly number[]> = {
  1: [2, 3, 5, 4, 20, 11, 12, 13, 14, 15, 19, 800000003, 800000382],
  2: [6, 7, 8, 20, 21, 22, 23, 24, 25, 26, 800000004, 800000383, 800000384],
  3: [29, 31, 32, 33, 34, 35, 800000385, 800000387, 36],
  4: [50, 800000386, 800000388],
};
const STAGE_MODULE_LEVELS: Record<Stage, readonly number[]> = { 1: [1, 2], 2: [3, 4], 3: [5], 4: [6] };
const POSITIONS = CREW_POSITION_ORDER.filter((position) => position !== CrewType.CREWMAN);

/** STU `OrionSlaveTrade`, here the droid market of the Hutts: auctions for single experienced droids. */
@Injectable()
export class DroidMarketService implements MaintenanceHandler {
  readonly name = 'droid-market';
  private readonly timezone = process.env.GAME_TIMEZONE?.trim() || DEFAULT_GAME_TIMEZONE;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    private readonly messaging: MessagingService,
    private readonly gameData: GameDataService,
  ) {}

  /** Inclusive on both ends; tests replace it. */
  protected random(min: number, max: number): number {
    return randomInt(min, max + 1);
  }

  async run(now: Date): Promise<string> {
    const afterCommit: Array<() => void> = [];
    const summary = await this.dataSource.transaction(async (manager) => {
      const post = await huttPost(manager, true);
      if (!post) return 'Kein Hutten-Posten';
      const closed = await this.closeExpired(manager, post, now, afterCommit);
      const opened = await this.open(manager, now);
      return `${closed} Droiden-Auktionen beendet, ${opened} eröffnet`;
    });
    for (const notify of afterCommit) notify();
    return summary;
  }

  async overview(userId: number, now = new Date()): Promise<TradeDroidMarketDto> {
    const { manager } = this.dataSource;
    const post = await huttPost(manager);
    if (!post || !(await hasLicense(manager, post.id, userId, now))) {
      return { hasLicense: false, tradePostName: post?.name ?? null, prestige: 0, account: [], auctions: [], sold: [] };
    }
    const [user, auctions, sold, account, rankName] = await Promise.all([
      manager.findOneByOrFail(User, { id: userId }),
      manager.find(DroidAuction, {
        where: { completedAt: IsNull(), startsAt: LessThanOrEqual(now), endsAt: MoreThan(now) },
        relations: { bidder: true },
        order: { endsAt: 'ASC', id: 'ASC' },
      }),
      manager.find(DroidAuction, {
        where: { completedAt: MoreThanOrEqual(new Date(now.getTime() - HISTORY_DAYS * 24 * HOUR_MS)) },
        relations: { bidder: true },
        order: { completedAt: 'DESC', id: 'DESC' },
      }),
      manager.find(TradeAccountStorage, { where: { tradePostId: post.id, userId, amount: MoreThan(0) } }),
      loadCrewRankNames(manager, [userId]),
    ]);
    const droid = (auction: DroidAuction) => ({
      id: auction.id,
      name: auction.name,
      rankLabel: rankName(userId, auction.rank),
      portraitUrl: droidPortraitUrl(auction.skills[0]?.position, isAlternativeDroidPortrait(auction.id)),
      skills: auction.skills,
      currency: auction.wantCommodityId === null
        ? null
        : { commodityId: auction.wantCommodityId, commodityName: this.currency(auction, post).name },
      bidder: auction.bidder ? { id: auction.bidder.id, name: auction.bidder.username } : null,
      amount: auction.amount,
    });
    return {
      hasLicense: true,
      tradePostName: post.name,
      prestige: user.prestige,
      account: account.map(({ commodityId, amount }) => ({ commodityId, amount })),
      auctions: auctions.map((auction) => ({ ...droid(auction), isOwnBid: auction.bidderId === userId, endsAt: auction.endsAt.toISOString() })),
      sold: sold.map((auction) => ({ ...droid(auction), soldAt: auction.completedAt!.toISOString() })),
    };
  }

  async bid(auctionId: number, userId: number, amount: number, now = new Date()): Promise<{ message: string }> {
    if (!Number.isInteger(amount) || amount < 1 || amount > 2_147_483_647) throw new BadRequestException('Ungültiges Gebot');
    const afterCommit: Array<() => void> = [];
    const message = await this.dataSource.transaction(async (manager) => {
      // Lock order like the other Hutt auctions: post, auction, player.
      const post = await huttPost(manager, true);
      const auction = await manager.findOne(DroidAuction, { where: { id: auctionId }, lock: { mode: 'pessimistic_write' } });
      if (!post || !auction || auction.completedAt || auction.startsAt > now || auction.endsAt <= now) throw new BadRequestException(NOT_AVAILABLE);
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user || user.isNpc) throw new ForbiddenException('NPCs können nicht mitbieten');
      if (!(await hasLicense(manager, post.id, userId, now))) throw new ForbiddenException(HUTT_LICENSE_REQUIRED);
      if (amount <= auction.amount) throw new BadRequestException('Das Gebot muss höher als das aktuelle Gebot sein');

      const currency = this.currency(auction, post);
      const own = auction.bidderId === userId;
      const due = own ? amount - auction.amount : amount;
      await takeStake(manager, this.prestige, currency, user, due, `-${due} Ansehen: Gebot im Droiden-Handel`);
      if (auction.bidderId !== null && !own) {
        await returnStake(manager, this.prestige, currency, auction.bidderId, auction.amount, `${auction.amount} Ansehen: Du wurdest im Droiden-Handel überboten`);
        await this.notify(
          auction.bidderId,
          `Du wurdest im Droiden-Handel bei ${auction.name} überboten. Dein Gebot von ${auction.amount} ${currency.name} wurde dir zurückerstattet.`,
          manager, afterCommit,
        );
      }
      await manager.update(DroidAuction, { id: auction.id }, { bidderId: userId, amount });
      return own ? `Dein Gebot wurde auf ${amount} ${currency.name} erhöht` : `Du bist mit ${amount} ${currency.name} aktuell Meistbietender`;
    });
    for (const notify of afterCommit) notify();
    return { message };
  }

  private async closeExpired(manager: EntityManager, post: TradePost, now: Date, afterCommit: Array<() => void>): Promise<number> {
    const expired = await manager.find(DroidAuction, {
      where: { completedAt: IsNull(), endsAt: LessThanOrEqual(now) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const auction of expired) {
      if (auction.bidderId === null) {
        await manager.delete(DroidAuction, { id: auction.id });
        continue;
      }
      const [droid] = await createDroidCrew(manager, this.gameData, auction.bidderId, 1, { tradePostId: post.id });
      await manager.update(Crew, { id: droid.id }, { name: auction.name, rank: auction.rank });
      await manager.insert(CrewSkill, auction.skills.map((skill) => ({ crewId: droid.id, ...skill })));
      await manager.update(DroidAuction, { id: auction.id }, { completedAt: now });
      await this.notify(
        auction.bidderId,
        `Du hast im Droiden-Handel ${auction.name} ersteigert. Der Droide wartet am Handelsposten "${post.name}" auf dich: Ein Schiff vor Ort kann ihn über das Handelsmenü an Bord holen.`,
        manager, afterCommit,
      );
    }
    return expired.length;
  }

  /** STU: new auctions only once the last ones are over. */
  private async open(manager: EntityManager, now: Date): Promise<number> {
    if (await manager.existsBy(DroidAuction, { completedAt: IsNull() })) return 0;
    const endsAt = this.auctionEnd(now);
    const stages = this.stages();
    for (const stage of stages) {
      const { rank, expertise, next } = this.rankFor(stage);
      const position = POSITIONS[this.random(0, POSITIONS.length - 1)];
      const others = POSITIONS.filter((candidate) => candidate !== position);
      const skills = [{ position, expertise: this.random(expertise, Math.max(expertise, next - 1)) }];
      for (let extra = this.random(0, 3); extra > 0; extra -= 1) {
        const [secondary] = others.splice(this.random(0, others.length - 1), 1);
        skills.push({ position: secondary, expertise: this.random(1, Math.max(1, expertise - 1)) });
      }
      await manager.save(DroidAuction, manager.create(DroidAuction, {
        name: `B1-${this.random(1000, 9999)}`, rank, skills, wantCommodityId: this.wantedCommodity(stage), bidderId: null, amount: 0,
        startsAt: now, endsAt, completedAt: null,
      }));
    }
    return stages.length;
  }

  /** STU `determineStages`: one simple droid for sure, better ones by chance. */
  private stages(): Stage[] {
    const stages: Stage[] = [1];
    for (const [stage, chance, attempts] of [[1, 60, 2], [2, 40, 2], [3, 25, 2]] as const) {
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (stages.length < MAX_AUCTIONS && this.random(1, 100) <= chance) stages.push(stage);
      }
    }
    if (stages.length < MAX_AUCTIONS && this.random(1, 30) === 1) stages.push(4);
    while (stages.length < MIN_AUCTIONS) stages.push(1);
    return stages;
  }

  /** STU `getRankForStage`, with the expertise the rank needs and the one of the next rank. */
  private rankFor(stage: Stage) {
    const roll = this.random(1, 100);
    const rank = {
      1: roll <= 20 ? CrewRank.CREWMAN : roll <= 50 ? CrewRank.ENSIGN : CrewRank.JUNIOR_LIEUTENANT,
      2: roll <= 60 ? CrewRank.LIEUTENANT : CrewRank.LIEUTENANT_COMMANDER,
      3: roll <= 90 ? CrewRank.COMMANDER : CrewRank.CAPTAIN,
      4: roll <= 5 ? CrewRank.ADMIRAL : CrewRank.COMMODORE,
    }[stage];
    const index = CREW_RANKS.findIndex((entry) => entry.rank === rank);
    const { expertise } = CREW_RANKS[index];
    return { rank, expertise, next: CREW_RANKS[index + 1]?.expertise ?? expertise };
  }

  /** STU `getWantedCommodity`: goods or neutral standard modules of the stage, or prestige (`null`). */
  private wantedCommodity(stage: Stage): number | null {
    const modules = this.gameData
      .getAllFabricationItems()
      .filter((item) =>
        item.queueType === 'MODULE' && !item.faction && item.shipyardType !== 'SPECIAL' &&
        STAGE_MODULE_LEVELS[stage].includes(item.moduleLevel ?? 0))
      .map((item) => item.outputCommodityId);
    const choices = [...STAGE_COMMODITIES[stage], ...new Set(modules)].filter((id) => this.gameData.getCommodity(id)?.isTradeable);
    const pick = this.random(0, choices.length);
    return choices[pick] ?? null;
  }

  /** STU: 03:00 of the day after tomorrow, in game time. */
  private auctionEnd(now: Date): Date {
    const days = new Set([getCalendarDateNumber(now, this.timezone)]);
    for (let time = Math.ceil(now.getTime() / HOUR_MS) * HOUR_MS; ; time += HOUR_MS) {
      const hour = new Date(time);
      days.add(getCalendarDateNumber(hour, this.timezone));
      if (days.size === 3 && getHourInTimezone(hour, this.timezone) === 3) return hour;
    }
  }

  private currency(auction: DroidAuction, post: TradePost): StakeCurrency {
    const commodityId = auction.wantCommodityId;
    const name = commodityId === null ? 'Ansehen' : (this.gameData.getCommodity(commodityId)?.name ?? `Ware #${commodityId}`);
    return { tradePostId: post.id, commodityId, name };
  }

  private notify(userId: number, text: string, manager: EntityManager, afterCommit: Array<() => void>) {
    return this.messaging.sendSystem(userId, text, undefined, MessageFolder.TRADE, undefined, false, { manager, afterCommit });
  }
}
