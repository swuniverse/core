import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { CargoItem } from './entities/cargo-item.entity';

/** Refuse a locked row instead of waiting for it. */
interface HoldLock {
  nowait?: boolean;
}

/** Units of cargo aboard a ship or station. */
export async function holdUsed(manager: EntityManager, spacecraftId: number): Promise<number> {
  return (await manager.sum(CargoItem, 'amount', { spacecraftId })) ?? 0;
}

/** Stores goods. Callers that load actively check the free space first; returned goods may overload a hold (STU). */
export async function putInHold(
  manager: EntityManager,
  spacecraftId: number,
  commodityId: number,
  amount: number,
  lock?: HoldLock,
): Promise<CargoItem | null> {
  assertAmount(amount);
  if (amount === 0) return null;
  const row =
    (await lockedRow(manager, spacecraftId, commodityId, lock)) ??
    manager.create(CargoItem, { spacecraftId, commodityId, amount: 0 });
  row.amount += amount;
  return manager.save(CargoItem, row);
}

/** Takes goods out or refuses when there are not enough. */
export async function takeFromHold(
  manager: EntityManager,
  spacecraftId: number,
  commodityId: number,
  amount: number,
  refusal = 'Nicht genug Waren im Lagerraum',
  lock?: HoldLock,
): Promise<void> {
  assertAmount(amount);
  if (amount === 0) return;
  const row = await lockedRow(manager, spacecraftId, commodityId, lock);
  if (!row || row.amount < amount) throw new BadRequestException(refusal);
  row.amount -= amount;
  if (row.amount === 0) await manager.remove(CargoItem, row);
  else await manager.save(CargoItem, row);
}

/** Amount of one commodity aboard, locked until the transaction ends. */
export async function stockInHold(
  manager: EntityManager,
  spacecraftId: number,
  commodityId: number,
): Promise<number> {
  return (await lockedRow(manager, spacecraftId, commodityId))?.amount ?? 0;
}

function lockedRow(
  manager: EntityManager,
  spacecraftId: number,
  commodityId: number,
  { nowait = false }: HoldLock = {},
): Promise<CargoItem | null> {
  return manager.findOne(CargoItem, {
    where: { spacecraftId, commodityId },
    lock: { mode: 'pessimistic_write', ...(nowait ? { onLocked: 'nowait' as const } : {}) },
  });
}

function assertAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) throw new Error(`Invalid cargo amount ${amount}`);
}
