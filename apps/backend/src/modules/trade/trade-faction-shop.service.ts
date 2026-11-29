import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import type { TradeFactionShopDto } from '@swuniverse/shared';
import { NpcKey } from '../auth/npc-account.service';
import { User } from '../auth/user.entity';
import { PrestigeService } from '../prestige/prestige.service';
import { AdminShipBuildplan } from '../spacecraft/entities/admin-ship-buildplan.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { TradePost } from './entities/trade-post.entity';
import type { TradeDealFulfillment } from './trade-deal-fulfillment.port';
import { hasLicense, TradeDealService } from './trade-deal.service';
import {
  FACTION_SHOP_CATALOG,
  FACTION_SHOP_CATEGORY_LABEL,
  factionShopOfferId,
  factionShopPrice,
  CARTOGRAPHER_VARIANT,
  type FactionShopEntry,
  type FactionShopFaction,
} from './trade-faction-shop';

const SUPPLY_FACTION: Record<string, FactionShopFaction> = {
  [NpcKey.REBEL_SUPPLY]: 'REBEL_ALLIANCE',
  [NpcKey.EMPIRE_SUPPLY]: 'GALACTIC_EMPIRE',
};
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
  ) {}

  registerFulfillment(fulfillment: TradeDealFulfillment): void {
    this.fulfillment = fulfillment;
  }

  async list(userId: number, now = new Date()): Promise<TradeFactionShopDto> {
    const manager = this.dataSource.manager;
    const user = await manager.findOneBy(User, { id: userId });
    if (!user) throw new NotFoundException('Spieler nicht gefunden');
    const posts = (await this.factionPosts(manager)).filter(({ faction }) => user.faction === faction);
    const classes = await manager.find(ShipClassDef, {
      where: { key: In(Object.values(FACTION_SHOP_CATALOG).flat().map((entry) => entry.key)) },
    });
    const classByKey = new Map(classes.map((shipClass) => [shipClass.key, shipClass]));
    const plans = await this.plans(manager, classes);
    const details = await this.deals.buildplansByIds(manager, [...plans.values()].map((plan) => plan.id));
    const planOf = (shipClass: ShipClassDef, entry: FactionShopEntry) => plans.get(planName(shipClass, entry));
    const result: TradeFactionShopDto['posts'] = [];
    for (const { post, faction } of posts) {
      result.push({
        tradePostId: post.id,
        tradePostName: post.name,
        factionName: FACTION_NAME[faction],
        hasLicense: await hasLicense(manager, post.id, userId, now),
        ships: FACTION_SHOP_CATALOG[faction].flatMap((entry) => {
          const shipClass = classByKey.get(entry.key);
          if (!shipClass) return [];
          const plan = planOf(shipClass, entry);
          return [{
            shipClassKey: factionShopOfferId(entry),
            shipClassName: entry.variant ? `${shipClass.name} „Kartograf“` : shipClass.name,
            category: FACTION_SHOP_CATEGORY_LABEL[entry.category],
            price: factionShopPrice(entry.category, entry.variant),
            buildplanName: plan?.name ?? null,
            buildplan: details.get(plan?.id ?? -1) ?? null,
          }];
        }),
      });
    }
    return { prestige: user.prestige, posts: result };
  }

  async buy(userId: number, tradePostId: number, shipClassKey: string, now = new Date()): Promise<{ message: string }> {
    if (!this.fulfillment) throw new Error('Trade deal fulfillment is not registered');
    const fulfillment = this.fulfillment;
    const name = await this.dataSource.transaction(async (manager) => {
      const post = await manager.findOne(TradePost, { where: { id: tradePostId, isActive: true }, lock: { mode: 'pessimistic_write' } });
      const entry = post && (await this.factionPosts(manager)).find((candidate) => candidate.post.id === post.id);
      if (!post || !entry) throw new NotFoundException('Fraktionshandelsposten nicht gefunden');
      const item = FACTION_SHOP_CATALOG[entry.faction].find((candidate) => factionShopOfferId(candidate) === shipClassKey);
      if (!item) throw new BadRequestException('Dieses Schiff wird hier nicht angeboten');
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user || user.isNpc) throw new ForbiddenException('NPCs können keine Schiffe kaufen');
      if (user.faction !== entry.faction) throw new ForbiddenException('Diese Versorgungsstelle verkauft nur an die eigene Fraktion');
      if (!(await hasLicense(manager, post.id, userId, now))) throw new ForbiddenException('Handelslizenz für diesen Handelsposten erforderlich');
      const price = factionShopPrice(item.category, item.variant);
      if (user.prestige < price) throw new BadRequestException('Du hast nicht genügend Prestige');
      const shipClass = await manager.findOneBy(ShipClassDef, { key: item.key });
      const plan = shipClass && (await this.plans(manager, [shipClass])).get(planName(shipClass, item));
      if (!shipClass || !plan) throw new BadRequestException('Dieses Schiff ist derzeit nicht verfügbar');
      await fulfillment.createShip(manager, { userId, buildplanId: plan.id, locationId: post.locationId });
      await this.prestige.change(userId, -price, `-${price} Prestige: ${shipClass.name} am Handelsposten ${post.name} gekauft`, manager);
      return item.variant ? `${shipClass.name} „Kartograf“` : shipClass.name;
    });
    return { message: `${name} wurde am Handelsposten bereitgestellt` };
  }

  private async factionPosts(manager: EntityManager): Promise<Array<{ post: TradePost; faction: FactionShopFaction }>> {
    const owners = await manager.find(User, { where: { npcKey: In(Object.keys(SUPPLY_FACTION)) }, select: { id: true, npcKey: true } });
    if (!owners.length) return [];
    const posts = await manager.find(TradePost, { where: { ownerId: In(owners.map((owner) => owner.id)), isActive: true }, order: { id: 'ASC' } });
    return posts.flatMap((post) => {
      const owner = owners.find((candidate) => candidate.id === post.ownerId);
      return owner?.npcKey ? [{ post, faction: SUPPLY_FACTION[owner.npcKey] }] : [];
    });
  }

  /** The admin buildplans of the offered fits (`Standard <class>` / `Kartograf <class>`), by name. */
  private async plans(manager: EntityManager, classes: ShipClassDef[]): Promise<Map<string, AdminShipBuildplan>> {
    const plans = await manager.find(AdminShipBuildplan, { where: { shipClassId: In(classes.map((c) => c.id)) }, order: { id: 'ASC' } });
    return new Map(plans.map((plan) => [plan.name, plan]));
  }
}

const planName = (shipClass: ShipClassDef, entry: FactionShopEntry): string =>
  `${entry.variant === CARTOGRAPHER_VARIANT ? 'Kartograf' : 'Standard'} ${shipClass.name}`;
