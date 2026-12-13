import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { GameDataChange, GameDataChangeAction } from './entities/game-data-change.entity';

export interface GameDataChangeInput {
  domain: string;
  entityKey: string;
  action: GameDataChangeAction;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export const GAME_DATA_CHANGES_LIMIT = 200;

@Injectable()
export class GameDataChangeLogService {
  constructor(private readonly dataSource: DataSource) {}

  /** Takes the caller's transaction manager so the entry commits or rolls back with the change. */
  record(manager: EntityManager, adminUserId: number, change: GameDataChangeInput): Promise<GameDataChange> {
    return manager.save(GameDataChange, manager.create(GameDataChange, { adminUserId, ...change }));
  }

  /** Newest first, optionally narrowed to one domain and key. */
  list(filter: { domain?: string; entityKey?: string }): Promise<GameDataChange[]> {
    return this.dataSource.getRepository(GameDataChange).find({
      where: {
        ...(filter.domain ? { domain: filter.domain } : {}),
        ...(filter.entityKey ? { entityKey: filter.entityKey } : {}),
      },
      order: { changedAt: 'DESC', id: 'DESC' },
      take: GAME_DATA_CHANGES_LIMIT,
    });
  }
}
