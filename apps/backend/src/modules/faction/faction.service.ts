import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { FactionEntity } from './entities/faction.entity';
import { User } from '../auth/user.entity';
import { nonNpcUsers } from '../auth/non-npc-users';

/** Factions that are never open to players; they only classify hulls and NPC content. */
export const NON_PLAYER_FACTIONS: ReadonlyArray<{ key: string; name: string; colorPrimary: string; colorSecondary: string }> = [
  { key: 'DROIDS', name: 'Droiden', colorPrimary: '#a3a3a3', colorSecondary: '#e5e5e5' },
  { key: 'NEUTRAL', name: 'Neutral', colorPrimary: '#78716c', colorSecondary: '#d6d3d1' }, // reserved for later
  { key: 'OLDTIMER', name: 'Oldtimer', colorPrimary: '#a16207', colorSecondary: '#fde68a' },
];

export function isPlayerFactionKey(key: string): boolean {
  return (Object.values(Faction) as string[]).includes(key);
}

/** STU `FactionItem::hasFreePlayerSlots`. */
export function hasFreePlayerSlots(
  faction: Pick<FactionEntity, 'playerLimit'>,
  playerCount: number,
): boolean {
  return faction.playerLimit === 0 || playerCount < faction.playerLimit;
}

function countFactionPlayers(manager: EntityManager, factionId: number): Promise<number> {
  return nonNpcUsers(manager.getRepository(User).createQueryBuilder('u'), 'u')
    .andWhere('u.factionId = :factionId', { factionId })
    .getCount();
}

/**
 * STU `Register`: rejects unknown, unselectable and full factions. Locks the
 * faction row so parallel joins inside the caller's transaction cannot overbook.
 */
export async function lockJoinableFaction(
  manager: EntityManager,
  where: { id: number } | { key: string },
): Promise<FactionEntity> {
  const faction = await manager.getRepository(FactionEntity).findOne({
    where,
    lock: { mode: 'pessimistic_write' },
  });
  if (!faction) throw new BadRequestException('Unbekannte Fraktion.');
  if (!isPlayerFactionKey(faction.key) || !faction.isSelectable) {
    throw new BadRequestException('Diese Fraktion ist derzeit nicht wählbar.');
  }
  if (!hasFreePlayerSlots(faction, await countFactionPlayers(manager, faction.id))) {
    throw new BadRequestException(
      'Bei dieser Fraktion sind alle vorgesehenen Spielerplätze belegt.',
    );
  }
  return faction;
}

@Injectable()
export class FactionService {
  constructor(
    @InjectRepository(FactionEntity)
    private readonly factionRepo: Repository<FactionEntity>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async findAll(): Promise<
    (FactionEntity & { playerCount: number; hasFreePlayerSlots: boolean })[]
  > {
    const factions = await this.factionRepo.find({ relations: { modifiers: true } });
    // Same count as lockJoinableFaction: every non-NPC account of the faction (STU).
    const counts: { factionId: number; count: string }[] = await nonNpcUsers(
      this.userRepo.createQueryBuilder('u'),
      'u',
    )
      .select('u.factionId', 'factionId')
      .addSelect('COUNT(*)', 'count')
      .andWhere('u.factionId IS NOT NULL')
      .groupBy('u.factionId')
      .getRawMany();
    const countMap = Object.fromEntries(counts.map((r) => [r.factionId, +r.count]));
    return factions.map((f) => {
      const playerCount = countMap[f.id] ?? 0;
      return Object.assign(f, {
        playerCount,
        hasFreePlayerSlots: hasFreePlayerSlots(f, playerCount),
      });
    });
  }

  findById(id: number): Promise<FactionEntity | null> {
    return this.factionRepo.findOneBy({ id });
  }

  async updateSelectability(
    id: number,
    isSelectable: boolean,
  ): Promise<FactionEntity> {
    return this.updateAdminFields(id, { isSelectable });
  }

  async updatePlayerLimit(id: number, playerLimit: number): Promise<FactionEntity> {
    return this.updateAdminFields(id, { playerLimit });
  }

  private async updateAdminFields(
    id: number,
    fields: Partial<Pick<FactionEntity, 'isSelectable' | 'playerLimit'>>,
  ): Promise<FactionEntity> {
    const faction = await this.findById(id);
    if (!faction) {
      throw new NotFoundException('Faction not found');
    }
    return this.factionRepo.save(Object.assign(faction, fields));
  }

  findByKey(key: Faction | string): Promise<FactionEntity | null> {
    return this.factionRepo.findOne({
      where: { key },
      relations: { modifiers: true },
    });
  }
}
