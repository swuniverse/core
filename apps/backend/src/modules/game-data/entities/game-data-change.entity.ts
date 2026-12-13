import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type GameDataChangeAction = 'CREATE' | 'UPDATE' | 'DELETE';

/** One admin change to game data, written in the same transaction as the change (ADR-0010). */
@Entity('game_data_changes')
@Index('IDX_game_data_changes_domain_key_time', ['domain', 'entityKey', 'changedAt'])
export class GameDataChange {
  @PrimaryGeneratedColumn()
  id: number;

  /** Null once the admin account was deleted; the entry itself stays. */
  @Column({ type: 'int', nullable: true })
  adminUserId: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  changedAt: Date;

  @Column({ length: 32 })
  domain: string;

  /** Domain key of the changed row: STU rump ID, ship class key, item key. */
  @Column({ length: 128 })
  entityKey: string;

  @Column({ type: 'varchar', length: 8 })
  action: GameDataChangeAction;

  @Column({ type: 'jsonb', nullable: true })
  before: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  after: Record<string, unknown> | null;
}
