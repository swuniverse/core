import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrestigeService } from '../prestige/prestige.service';
import { OrderBroadcastService } from './order-broadcast.service';

export function rankPromotionMessage(rankName: string): string {
  return `Ihre Leistungen sind beeindruckend. Sie wurden daher zum ${rankName} befördert.`;
}

/** Order 66 an den Spieler bei jedem Rangaufstieg (Lifetime-Ansehen überschreitet eine Rangschwelle). */
@Injectable()
export class RankPromotionOrderService implements OnModuleInit {
  constructor(
    private readonly prestige: PrestigeService,
    private readonly orders: OrderBroadcastService,
  ) {}

  onModuleInit(): void {
    this.prestige.registerPromotionListener(async ({ userId, rank, manager }) => {
      await this.orders.send(rankPromotionMessage(rank.name), userId, null, null, manager);
    });
  }
}
