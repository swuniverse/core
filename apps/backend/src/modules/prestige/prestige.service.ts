import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { prestigeRankFor, type Faction, type PrestigeRankDto } from '@swuniverse/shared';
import { PrestigeHistoryEntry } from './entities/prestige-history-entry.entity';

export type RankPromotionListener = (info: {
  userId: number;
  rank: PrestigeRankDto;
  /** Buchungstransaktion: DB-Zugriffe müssen darüber laufen, sonst warten sie ewig auf deren Sperre des Spielers. */
  manager: EntityManager;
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
      await this.notifyPromotion(entityManager, user.id, user.faction, amount);
  }

  /** Meldet einen Rangaufstieg, wenn die Lifetime-Summe durch `amount` eine Schwelle überschritten hat. */
  private async notifyPromotion(
    entityManager: EntityManager,
    userId: number,
    faction: Faction,
    amount: number,
  ): Promise<void> {
    try {
      // Innerhalb der Buchungstransaktion ein Savepoint: ein SQL-Fehler hier bricht sie nicht ab.
      await entityManager.transaction(async (manager) => {
        const row = await manager
          .getRepository(PrestigeHistoryEntry)
          .createQueryBuilder('entry')
          .select('COALESCE(SUM(entry.amount), 0)', 'total')
          .where('entry.userId = :userId AND entry.amount > 0', { userId })
          .getRawOne<{ total: string }>();
        const lifetime = Number(row?.total ?? 0);
        const rank = prestigeRankFor(faction, lifetime);
        if (rank.level <= prestigeRankFor(faction, lifetime - amount).level) return;
        for (const listener of this.promotionListeners)
          await listener({ userId, rank, manager });
      });
    } catch {
      // Eine fehlgeschlagene Beförderungsmeldung darf die Ansehen-Buchung nicht zurückrollen.
    }
  }
}
