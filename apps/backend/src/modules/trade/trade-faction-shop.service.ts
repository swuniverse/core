import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { AURODIUM_COMMODITY_ID, type TradeFactionShopDto } from '@swuniverse/shared';
import { NpcKey } from '../auth/npc-account.service';
import { User } from '../auth/user.entity';
import { GameDataService } from '../game-data/game-data.service';
import { PrestigeService } from '../prestige/prestige.service';
import { AdminShipBuildplan } from '../spacecraft/entities/admin-ship-buildplan.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { TradeAccountStorage } from './entities/trade-account-storage.entity';
import { TradePost } from './entities/trade-post.entity';
import type { TradeDealFulfillment } from './trade-deal-fulfillment.port';
import { addToAccount, hasLicense, PRESTIGE_PER_CREDIT, TradeDealService } from './trade-deal.service';
import {
  FACTION_SHOP_CATALOG,
  NEUTRAL_SHOP_CATALOG,
  FACTION_SHOP_CATEGORY_LABEL,
  factionShopOfferId,
  factionShopPrice,
  isShopEntryAvailable,
  type FactionShopEntry,
  type FactionShopFaction,
} from './trade-faction-shop';

export const SUPPLY_FACTION: Record<string, FactionShopFaction> = {
  [NpcKey.REBEL_SUPPLY]: 'REBEL_ALLIANCE',
  [NpcKey.EMPIRE_SUPPLY]: 'GALACTIC_EMPIRE',
};
/** The Hutt post sells the other faction's ships for this multiple of the own-faction price. */
export const HUTT_SHOP_PRICE_FACTOR = 1.5;
const OTHER_FACTION: Record<FactionShopFaction, FactionShopFaction> = {
  REBEL_ALLIANCE: 'GALACTIC_EMPIRE',
  GALACTIC_EMPIRE: 'REBEL_ALLIANCE',
};
type ShopOffer = { entry: FactionShopEntry; price: number };
type ShopPost = { post: TradePost; factionName: string; foreign: boolean; offers: ShopOffer[] };
const FACTION_NAME: Record<FactionShopFaction, string> = {
  REBEL_ALLIANCE: 'Rebellenallianz',
  GALACTIC_EMPIRE: 'Galaktisches Imperium',
};

/** Prestige shop of the faction trade posts: standard-fit fighters and corvettes, sold only to the post's own faction. */
@Injectable()
export class TradeFactionShopService {
  private fulfillment: TradeDealFulfillment | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    private readonly deals: TradeDealService,
    private readonly gameData: GameDataService,
  ) {}

  registerFulfillment(fulfillment: TradeDealFulfillment): void {
    this.fulfillment = fulfillment;
  }

  async list(userId: number, now = new Date()): Promise<TradeFactionShopDto> {
    const manager = this.dataSource.manager;
    const user = await manager.findOneBy(User, { id: userId });
    if (!user) throw new NotFoundException('Spieler nicht gefunden');
    const posts = await this.shopPosts(manager, user);
    const classes = await manager.find(ShipClassDef, {
      where: { key: In([...Object.values(FACTION_SHOP_CATALOG).flat(), ...NEUTRAL_SHOP_CATALOG].map((entry) => entry.key)) },
    });
    const classByKey = new Map(classes.map((shipClass) => [shipClass.key, shipClass]));
    const plans = await this.plans(manager, classes);
    const details = await this.deals.buildplansByIds(manager, [...plans.values()].map((plan) => plan.id));
    const planOf = (shipClass: ShipClassDef, entry: FactionShopEntry) => plans.get(planKey(shipClass.id, entry.variant));
    const result: TradeFactionShopDto['posts'] = [];
    for (const { post, factionName, foreign, offers } of posts) {
      result.push({
        tradePostId: post.id,
        tradePostName: post.name,
        factionName,
        foreign,
        hasLicense: await hasLicense(manager, post.id, userId, now),
        ships: offers.flatMap(({ entry, price }) => {
          const shipClass = classByKey.get(entry.key);
          if (!shipClass) return [];
          const plan = planOf(shipClass, entry);
          const asHull = entry.hullPrice !== undefined;
          return [{
            shipClassKey: factionShopOfferId(entry),
            shipClassName: entry.variant ? `${shipClass.name} „Kartograf“` : shipClass.name,
            category: FACTION_SHOP_CATEGORY_LABEL[entry.category],
            price,
            available: isShopEntryAvailable(entry),
            delivery: asHull ? 'HULL' : 'SHIP',
            buildplanName: asHull ? shipClass.name : (plan?.name ?? null),
            buildplan: asHull ? this.deals.describePlan(this.hangarPlan(shipClass), shipClass) : (details.get(plan?.id ?? -1) ?? null),
          }];
        }),
      });
    }
    return { prestige: user.prestige, posts: result };
  }

  async buy(userId: number, tradePostId: number, shipClassKey: string, now = new Date(), payWith: 'PRESTIGE' | 'CREDITS' = 'PRESTIGE'): Promise<{ message: string }> {
    if (!this.fulfillment) throw new Error('Trade deal fulfillment is not registered');
    const fulfillment = this.fulfillment;
    const message = await this.dataSource.transaction(async (manager) => {
      const post = await manager.findOne(TradePost, { where: { id: tradePostId, isActive: true }, lock: { mode: 'pessimistic_write' } });
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user || user.isNpc) throw new ForbiddenException('NPCs können keine Schiffe kaufen');
      const entry = post && (await this.shopPosts(manager, user)).find((candidate) => candidate.post.id === post.id);
      if (!post || !entry) {
        if (post && (await this.allPosts(manager)).some((candidate) => candidate.post.id === post.id)) {
          throw new ForbiddenException('Diese Versorgungsstelle verkauft nur an die eigene Fraktion');
        }
        throw new NotFoundException('Fraktionshandelsposten nicht gefunden');
      }
      const offer = entry.offers.find((candidate) => factionShopOfferId(candidate.entry) === shipClassKey);
      if (!offer) throw new BadRequestException('Dieses Schiff wird hier nicht angeboten');
      if (!isShopEntryAvailable(offer.entry)) throw new BadRequestException('Dieses Schiff ist noch nicht erhältlich');
      if (!(await hasLicense(manager, post.id, userId, now))) throw new ForbiddenException('Handelslizenz für diesen Handelsposten erforderlich');
      const item = offer.entry;
      const price = offer.price;
      // The Hutt post also takes credits (aurodium on the account): 10 Ansehen = 1 Credit, rounded up.
      const payCredits = payWith === 'CREDITS' && entry.foreign;
      const creditPrice = Math.ceil(price / PRESTIGE_PER_CREDIT);
      const credits = payCredits
        ? await manager.findOne(TradeAccountStorage, {
            where: { tradePostId: post.id, userId, commodityId: AURODIUM_COMMODITY_ID },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
      if (payCredits) {
        if ((credits?.amount ?? 0) < creditPrice) throw new BadRequestException('Du hast nicht genügend Credits auf diesem Handelsposten');
      } else if (user.prestige < price) {
        throw new BadRequestException('Du hast nicht genügend Ansehen');
      }
      const shipClass = await manager.findOneBy(ShipClassDef, { key: item.key });
      if (!shipClass) throw new BadRequestException('Dieses Schiff ist derzeit nicht verfügbar');
      const asHull = item.hullPrice !== undefined;
      if (asHull) {
        const hangar = this.gameData.getHangarShipDef(shipClass.key);
        if (!hangar) throw new BadRequestException('Dieses Schiff ist derzeit nicht verfügbar');
        await addToAccount(manager, post.id, userId, hangar.hangarCommodityId, 1);
      } else {
        const plan = (await this.plans(manager, [shipClass])).get(planKey(shipClass.id, item.variant));
        if (!plan) throw new BadRequestException('Dieses Schiff ist derzeit nicht verfügbar');
        await fulfillment.createShip(manager, { userId, buildplanId: plan.id, locationId: post.locationId, ignoreFactionLock: entry.foreign });
      }
      if (credits) {
        credits.amount -= creditPrice;
        if (credits.amount === 0) await manager.remove(credits);
        else await manager.save(credits);
      } else {
        await this.prestige.change(userId, -price, `-${price} Ansehen: ${shipClass.name} am Handelsposten ${post.name} gekauft`, manager);
      }
      return asHull
        ? `${shipClass.name} liegt als Rumpf in deinem Warenkonto am Handelsposten`
        : `${item.variant ? `${shipClass.name} „Kartograf“` : shipClass.name} wurde am Handelsposten bereitgestellt`;
    });
    return { message };
  }

  /** Posts the user may shop at: the own faction's supply posts, and the Hutt post with foreign and neutral hulls. */
  private async shopPosts(manager: EntityManager, user: Pick<User, 'faction'>): Promise<ShopPost[]> {
    const faction = (user.faction ?? null) as FactionShopFaction | null;
    const offer = (entry: FactionShopEntry, factor = 1): ShopOffer => ({ entry, price: Math.round((entry.hullPrice ?? factionShopPrice(entry.category, entry.variant)) * factor) });
    return (await this.allPosts(manager)).flatMap((entry): ShopPost[] => {
      if (entry.hutt) {
        // Neutral hulls are cheap for neutral players only; factions pay the surcharge for them like for foreign hulls.
        const foreignOffers = faction ? FACTION_SHOP_CATALOG[OTHER_FACTION[faction]].map((item) => offer(item, HUTT_SHOP_PRICE_FACTOR)) : [];
        const neutralOffers = NEUTRAL_SHOP_CATALOG.map((item) => offer(item, faction ? HUTT_SHOP_PRICE_FACTOR : 1));
        return [{ post: entry.post, factionName: 'Hutten-Kartell', foreign: true, offers: [...neutralOffers, ...foreignOffers] }];
      }
      return faction && entry.supplyFaction === faction
        ? [{ post: entry.post, factionName: FACTION_NAME[faction], foreign: false, offers: FACTION_SHOP_CATALOG[faction].map((item) => offer(item)) }]
        : [];
    });
  }

  /** The fit a hull starts with from the hangar. */
  private hangarPlan(shipClass: ShipClassDef) {
    return {
      id: 0,
      name: shipClass.name,
      shipClassId: shipClass.id,
      moduleSelections: (this.gameData.getHangarShipDef(shipClass.key)?.defaultModuleCommodityIds ?? []).map((commodityId) => ({ slotId: '', commodityId })),
    };
  }

  private async allPosts(manager: EntityManager): Promise<Array<{ post: TradePost; supplyFaction: FactionShopFaction | null; hutt: boolean }>> {
    const owners = await manager.find(User, {
      where: { npcKey: In([...Object.keys(SUPPLY_FACTION), NpcKey.HUTT_CARTEL]) },
      select: { id: true, npcKey: true },
    });
    if (!owners.length) return [];
    const posts = await manager.find(TradePost, { where: { ownerId: In(owners.map((owner) => owner.id)), isActive: true }, order: { id: 'ASC' } });
    return posts.flatMap((post): Array<{ post: TradePost; supplyFaction: FactionShopFaction | null; hutt: boolean }> => {
      const owner = owners.find((candidate) => candidate.id === post.ownerId);
      if (!owner?.npcKey) return [];
      if (owner.npcKey === NpcKey.HUTT_CARTEL) return [{ post, supplyFaction: null, hutt: true }];
      return [{ post, supplyFaction: SUPPLY_FACTION[owner.npcKey], hutt: false }];
    });
  }

  /** The standard plans of the offered fits, by class and variant: found by their flag, never by their name. */
  private async plans(manager: EntityManager, classes: ShipClassDef[]): Promise<Map<string, AdminShipBuildplan>> {
    const plans = await manager.find(AdminShipBuildplan, { where: { shipClassId: In(classes.map((c) => c.id)), isStandard: true }, order: { id: 'ASC' } });
    return new Map(plans.map((plan) => [planKey(plan.shipClassId, plan.variant), plan]));
  }
}

const planKey = (shipClassId: number, variant: string | null | undefined): string => `${shipClassId}:${variant ?? ''}`;
