import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { prestigeRankFor, type Faction, type PrestigeRankDto } from '@swuniverse/shared';
import { PrestigeHistoryEntry } from './entities/prestige-history-entry.entity';

export type RankPromotionListener = (info: {
  userId: number;
  rank: PrestigeRankDto;
}) => Promise<void> | void;

@Injectable()
export class PrestigeService {
  constructor(
    @InjectRepository(PrestigeHistoryEntry)
    private readonly historyRepo: Repository<PrestigeHistoryEntry>,
  ) {}

  private readonly promotionListeners: RankPromotionListener[] = [];

  /** Hook statt Abhängigkeit: der Kern-Service kennt kein Messaging (siehe AdminPrestigeModule). */
  registerPromotionListener(listener: RankPromotionListener): void {
    this.promotionListeners.push(listener);
  }

  async change(
    userId: number,
    amount: number,
    description: string,
    manager?: EntityManager,
  ): Promise<void> {
    if (amount === 0) return;

    const entityManager = manager ?? this.historyRepo.manager;
    const user = await entityManager.getRepository(User).findOneBy({ id: userId });
    if (!user || user.isNpc) return;

    const repository = manager?.getRepository(PrestigeHistoryEntry) ?? this.historyRepo;
    await repository.save(repository.create({ userId, amount, description }));
    await entityManager.increment(
      User,
      { id: userId },
      'prestige',
      amount,
    );
    if (amount > 0 && user.faction && this.promotionListeners.length > 0)
      await this.notifyPromotion(repository, user.id, user.faction, amount);
  }

  /** Meldet einen Rangaufstieg, wenn die Lifetime-Summe durch `amount` eine Schwelle überschritten hat. */
  private async notifyPromotion(
    repository: Repository<PrestigeHistoryEntry>,
    userId: number,
    faction: Faction,
    amount: number,
  ): Promise<void> {
    try {
      const row = await repository
        .createQueryBuilder('entry')
        .select('COALESCE(SUM(entry.amount), 0)', 'total')
        .where('entry.userId = :userId AND entry.amount > 0', { userId })
        .getRawOne<{ total: string }>();
      const lifetime = Number(row?.total ?? 0);
      const rank = prestigeRankFor(faction, lifetime);
      if (rank.level <= prestigeRankFor(faction, lifetime - amount).level) return;
      for (const listener of this.promotionListeners)
        await listener({ userId, rank });
    } catch {
      // Eine fehlgeschlagene Beförderungsmeldung darf die Ansehen-Buchung nicht zurückrollen.
    }
  }
}
