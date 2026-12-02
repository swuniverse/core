import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { OrderBroadcastService } from '../order-broadcast/order-broadcast.service';
import { AwardService } from './award.service';
import {
  BUG_HUNTER_AWARD,
  BUG_HUNTER_BOOST_DAYS,
  BUG_HUNTER_ORDER_EFFECT,
  bugHunterOrderMessage,
} from './bug-hunter-award';
import { factionAwardKey, ORDER_EFFECT_MARKER } from './faction-awards';

@Injectable()
export class BugHunterAwardService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly awards: AwardService,
    private readonly orders: OrderBroadcastService,
    private readonly dataSource: DataSource,
  ) {}

  /** Grants (stacking) the award, starts another 30-day boost and sends the order 66 to everyone. */
  async award(userId: number): Promise<{ granted: boolean; count: number }> {
    const player = await this.users.findOneBy({ id: userId });
    if (!player) throw new NotFoundException(`Player ${userId} not found`);
    const result = await this.awards.grant(userId, factionAwardKey(`${BUG_HUNTER_AWARD}_REBEL`, player.faction), {
      incrementExisting: true,
    });
    await this.dataSource.query(
      `INSERT INTO "bug_hunter_boosts" ("userId", "expiresAt") VALUES ($1, now() + make_interval(days => $2))`,
      [userId, BUG_HUNTER_BOOST_DAYS],
    );
    const name = player.displayName?.trim() || player.username;
    await this.orders.send(`${bugHunterOrderMessage(name)}${ORDER_EFFECT_MARKER}${BUG_HUNTER_ORDER_EFFECT}`);
    return result;
  }

  async activeBoosts(userId: number): Promise<number> {
    const rows: Array<{ n: number }> = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM "bug_hunter_boosts" WHERE "userId" = $1 AND "expiresAt" > now()`,
      [userId],
    );
    return rows[0]?.n ?? 0;
  }
}
