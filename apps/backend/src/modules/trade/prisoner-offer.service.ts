import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, type OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { AURODIUM_COMMODITY_ID, PRISONER_COMMODITY_ID, type TradePrisonerOffersDto } from '@swuniverse/shared';
import { NpcKey } from '../auth/npc-account.service';
import { User } from '../auth/user.entity';
import { MessagingService } from '../messaging/messaging.service';
import { OrderBroadcastService } from '../order-broadcast/order-broadcast.service';
import { PrestigeService } from '../prestige/prestige.service';
import { PrisonerOfferState } from './entities/prisoner-offer-state.entity';
import { TradeAccountStorage } from './entities/trade-account-storage.entity';
import { TradePost } from './entities/trade-post.entity';
import type { MaintenanceHandler } from '../tick/maintenance.service';
import { grantHuttenPoints, registerPrisonerListener } from './prisoner-offer.hook';
import { hasLicense, huttPost } from './trade-deal.service';

export const PRISONER_PRESTIGE_REWARD = 1000;
export const PRISONER_HUTT_CREDITS = 100;
export const PRISONER_HUTT_POINTS = 10;

const SUPPLY_FACTION: Record<string, 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE'> = {
  [NpcKey.REBEL_SUPPLY]: 'REBEL_ALLIANCE',
  [NpcKey.EMPIRE_SUPPLY]: 'GALACTIC_EMPIRE',
};
const FACTION_TEXT: Record<'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE', { name: string; dative: string; thanks: string }> = {
  GALACTIC_EMPIRE: { name: 'Galaktisches Imperium', dative: 'das Imperium', thanks: 'des Imperiums' },
  REBEL_ALLIANCE: { name: 'Rebellenallianz', dative: 'die Allianz', thanks: 'der Allianz' },
};

/** Order 66 of the faction NPC (shown with the player's faction image). */
export const prisonerFactionOrder = (faction: keyof typeof FACTION_TEXT): string =>
  `Du konntest die Geisel aus den Händen des Kopfgeldjägers befreien? Bring sie zu uns, der Dank ${FACTION_TEXT[faction].thanks} ist dir gewiss.`;

/** Order 66 of the Hutt Cartel. */
export const PRISONER_HUTT_ORDER =
  'Du hast eine interessante Geisel befreit? Ich habe einen Vorschlag für dich: Was bringt einem Ansehen, wenn man Credits haben kann? Bring mir die Geisel und ich werde dich gut dafür bezahlen. Seien wir ehrlich - du kennst den gefrorenen Ziegelstein nicht und es wird niemanden weiter interessieren.';

/**
 * Standing offers for the commodity "Gefangener": the faction supply posts pay 1000 prestige, the Hutt post
 * 100 credits. The offers show while the player owns a prisoner anywhere (ship, colony, trade account) and are
 * accepted against the prisoner in the trade account of that post. Order 66 goes out when a prisoner turns up.
 */
@Injectable()
export class PrisonerOfferService implements OnModuleInit, MaintenanceHandler {
  readonly name = 'prisoner-offers';
  private readonly logger = new Logger(PrisonerOfferService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    private readonly messaging: MessagingService,
    @Optional() private readonly orders?: OrderBroadcastService,
  ) {}

  onModuleInit(): void {
    registerPrisonerListener((userId) => this.check(userId));
  }

  async list(userId: number, now = new Date()): Promise<TradePrisonerOffersDto> {
    const manager = this.dataSource.manager;
    const user = await manager.findOneBy(User, { id: userId });
    if (!user || user.isNpc) return { offers: [] };
    if (!(await this.holders(manager, userId)).has(userId)) return { offers: [] };
    const posts = await this.recipientPosts(manager, user);
    const stock = posts.length
      ? await manager.find(TradeAccountStorage, {
          where: { userId, commodityId: PRISONER_COMMODITY_ID, tradePostId: In(posts.map((entry) => entry.post.id)) },
        })
      : [];
    const offers: TradePrisonerOffersDto['offers'] = [];
    for (const { post, faction } of posts) {
      offers.push({
        tradePostId: post.id,
        tradePostName: post.name,
        recipient: faction ? 'FACTION' : 'HUTT',
        recipientName: faction ? FACTION_TEXT[faction].name : 'Hutten-Kartell',
        rewardLabel: faction ? `${PRISONER_PRESTIGE_REWARD} Ansehen` : `${PRISONER_HUTT_CREDITS} Credits und ${PRISONER_HUTT_POINTS} Hutten-Punkte`,
        hasLicense: await hasLicense(manager, post.id, userId, now),
        inAccount: stock.find((row) => row.tradePostId === post.id)?.amount ?? 0,
      });
    }
    return { offers };
  }

  async redeem(userId: number, tradePostId: number, now = new Date()): Promise<{ message: string }> {
    const afterCommit: Array<() => Promise<void>> = [];
    const message = await this.dataSource.transaction(async (manager) => {
      const post = await manager.findOne(TradePost, { where: { id: tradePostId, isActive: true }, lock: { mode: 'pessimistic_write' } });
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user || user.isNpc) throw new ForbiddenException('NPCs können keine Gefangenen übergeben');
      const target = post && (await this.recipientPosts(manager, user)).find((entry) => entry.post.id === post.id);
      if (!post || !target) throw new NotFoundException('Dieser Posten nimmt von dir keine Gefangenen an');
      if (!(await hasLicense(manager, post.id, userId, now))) throw new ForbiddenException('Handelslizenz für diesen Handelsposten erforderlich');
      const row = await manager.findOne(TradeAccountStorage, {
        where: { tradePostId: post.id, userId, commodityId: PRISONER_COMMODITY_ID },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || row.amount < 1) throw new BadRequestException('Du hast keinen Gefangenen in deinem Warenkonto auf diesem Handelsposten');
      row.amount -= 1;
      if (row.amount === 0) await manager.remove(row);
      else await manager.save(row);

      let text: string;
      if (target.faction) {
        await this.prestige.change(userId, PRISONER_PRESTIGE_REWARD, `Für die Befreiung der Geisel hast du ${PRISONER_PRESTIGE_REWARD} Ansehen erhalten`, manager);
        text = `Gefangener wurde an ${FACTION_TEXT[target.faction].dative} übergeben.`;
      } else {
        const credits =
          (await manager.findOne(TradeAccountStorage, {
            where: { tradePostId: post.id, userId, commodityId: AURODIUM_COMMODITY_ID },
            lock: { mode: 'pessimistic_write' },
          })) ?? manager.create(TradeAccountStorage, { tradePostId: post.id, userId, commodityId: AURODIUM_COMMODITY_ID, amount: 0 });
        credits.amount += PRISONER_HUTT_CREDITS;
        await manager.save(credits);
        text = `Gefangener wurde an die Hutten übergeben.\nDie ${PRISONER_HUTT_CREDITS} Credits warten auf dich am Handelsposten '${post.name}'. Dazu erhältst du ${PRISONER_HUTT_POINTS} Hutten-Punkte.`;
        afterCommit.push(() => grantHuttenPoints(userId, PRISONER_HUTT_POINTS));
      }
      afterCommit.push(async () => {
        await this.messaging.sendSystem(userId, text);
      });
      return text.split('\n')[0];
    });
    for (const run of afterCommit) await run();
    // The offers close at once if this was the last prisoner.
    await this.check(userId).catch((error: unknown) => this.logger.warn(`Prisoner offer check failed: ${String(error)}`));
    return { message };
  }

  /** Nightly maintenance: the safety net for every way a prisoner can change hands (wrecks, takeovers, gifts). */
  async run(): Promise<string> {
    const { opened, closed } = await this.sync();
    return `${opened} Gefangenen-Angebote geöffnet, ${closed} geschlossen`;
  }

  /** One player, right after a prisoner was granted or handed in. */
  async check(userId: number): Promise<void> {
    const holding = await this.holders(this.dataSource.manager, userId);
    await this.apply(holding, [userId]);
  }

  /** Everyone: opens the offers (with order 66) for new holders and closes them for those who lost the prisoner. */
  async sync(): Promise<{ opened: number; closed: number }> {
    return this.apply(await this.holders(this.dataSource.manager), null);
  }

  private async apply(holding: Set<number>, only: number[] | null): Promise<{ opened: number; closed: number }> {
    const manager = this.dataSource.manager;
    const states = await manager.find(PrisonerOfferState, { where: { active: true, ...(only ? { userId: In(only) } : {}) } });
    const active = new Set(states.map((state) => state.userId));
    const toClose = [...active].filter((id) => !holding.has(id));
    const toOpen = [...holding].filter((id) => !active.has(id));
    if (toClose.length) await manager.update(PrisonerOfferState, { userId: In(toClose) }, { active: false });
    for (const userId of toOpen) {
      await manager.upsert(PrisonerOfferState, { userId, active: true }, ['userId']);
      await this.sendOrders(manager, userId);
    }
    return { opened: toOpen.length, closed: toClose.length };
  }

  /** Both order 66 messages; a failure never blocks the offers. */
  private async sendOrders(manager: EntityManager, userId: number): Promise<void> {
    try {
      const user = await manager.findOneBy(User, { id: userId });
      if (!user || user.isNpc || !this.orders) return;
      const faction = user.faction as keyof typeof FACTION_TEXT | null;
      if (faction && faction in FACTION_TEXT) await this.orders.send(prisonerFactionOrder(faction), userId);
      await this.orders.send(PRISONER_HUTT_ORDER, userId, null, NpcKey.HUTT_CARTEL);
    } catch (error) {
      this.logger.warn(`Prisoner order for user ${userId} failed: ${String(error)}`);
    }
  }

  /** Players owning a prisoner in a ship, a colony or a trade account (one player when `userId` is given). */
  private async holders(manager: EntityManager, userId?: number): Promise<Set<number>> {
    const filter = (column: string) => (userId === undefined ? '' : `AND ${column} = ${Number(userId)}`);
    const rows: Array<{ userId: number }> = await manager.query(
      `SELECT s."userId" AS "userId" FROM cargo_items c JOIN spacecraft s ON s.id = c."spacecraftId"
         WHERE c."commodityId" = $1 AND c.amount > 0 ${filter('s."userId"')}
       UNION SELECT col."userId" FROM colony_storage cs JOIN colonies col ON col.id = cs."colonyId"
         WHERE cs."commodityId" = $1 AND cs.amount > 0 AND col."userId" IS NOT NULL ${filter('col."userId"')}
       UNION SELECT t."userId" FROM trade_account_storage t
         WHERE t."commodityId" = $1 AND t.amount > 0 ${filter('t."userId"')}`,
      [PRISONER_COMMODITY_ID],
    );
    return new Set(rows.map((row) => Number(row.userId)));
  }

  /** The Hutt post and the supply posts of the player's own faction. */
  private async recipientPosts(
    manager: EntityManager,
    user: Pick<User, 'faction'>,
  ): Promise<Array<{ post: TradePost; faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null }>> {
    const result: Array<{ post: TradePost; faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null }> = [];
    const hutt = await huttPost(manager);
    if (hutt?.isActive) result.push({ post: hutt, faction: null });
    const owners = await manager.find(User, { where: { npcKey: In(Object.keys(SUPPLY_FACTION)) }, select: { id: true, npcKey: true } });
    const own = owners.filter((owner) => owner.npcKey && SUPPLY_FACTION[owner.npcKey] === user.faction);
    if (own.length) {
      const posts = await manager.find(TradePost, { where: { ownerId: In(own.map((owner) => owner.id)), isActive: true }, order: { id: 'ASC' } });
      for (const post of posts) result.push({ post, faction: user.faction as 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' });
    }
    return result;
  }
}
