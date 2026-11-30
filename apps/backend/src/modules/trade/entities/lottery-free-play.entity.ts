import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** One row per player who already received the Hutt Cartel's free Sabacc card (first license). */
@Entity('lottery_free_plays')
export class LotteryFreePlay {
  @PrimaryColumn({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 7 })
  period: string;

  @CreateDateColumn({ type: 'timestamp' })
  grantedAt: Date;
}
