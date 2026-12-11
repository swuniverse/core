import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { User } from '../auth/user.entity';
import type { PrestigeService } from '../prestige/prestige.service';
import { TradeAccountStorage } from './entities/trade-account-storage.entity';

/** What an auction is paid in: a commodity on the account at the post, or prestige when `null`. */
export interface StakeCurrency {
  tradePostId: number;
  commodityId: number | null;
  name: string;
}

/** Refuses when the player cannot pay; the account row is locked. STU `isEnoughAvailable`. */
export async function assertStake(manager: EntityManager, currency: StakeCurrency, user: User, amount: number): Promise<TradeAccountStorage | null> {
  if (currency.commodityId === null) {
    if (amount > user.prestige) throw new BadRequestException(`Du hast nicht genügend Ansehen, benötigt: ${amount - user.prestige}`);
    return null;
  }
  const storage = await manager.findOne(TradeAccountStorage, {
    where: { tradePostId: currency.tradePostId, userId: user.id, commodityId: currency.commodityId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!storage || storage.amount < amount) {
    throw new BadRequestException(`Nicht genügend ${currency.name} auf diesem Handelsposten vorhanden`);
  }
  return storage;
}

/** Takes a bid from the player. */
export async function takeStake(
  manager: EntityManager, prestige: PrestigeService, currency: StakeCurrency, user: User, amount: number, prestigeText: string,
): Promise<void> {
  const storage = await assertStake(manager, currency, user, amount);
  if (!storage) return prestige.change(user.id, -amount, prestigeText, manager);
  storage.amount -= amount;
  if (storage.amount === 0) await manager.remove(storage);
  else await manager.save(storage);
}

/** Gives a bid back. */
export async function returnStake(
  manager: EntityManager, prestige: PrestigeService, currency: StakeCurrency, userId: number, amount: number, prestigeText: string,
): Promise<void> {
  if (currency.commodityId === null) return prestige.change(userId, amount, prestigeText, manager);
  const key = { tradePostId: currency.tradePostId, userId, commodityId: currency.commodityId };
  const row =
    (await manager.findOne(TradeAccountStorage, { where: key, lock: { mode: 'pessimistic_write' } })) ??
    manager.create(TradeAccountStorage, { ...key, amount: 0 });
  row.amount += amount;
  await manager.save(row);
}
