import { CreateDateColumn, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../auth/user.entity';
import { TradePost } from './trade-post.entity';

/**
 * STU database entry of a trade post (category 3): made by opening the post's trade menu
 * with a ship. Separate from `TradePostDiscovery`, which only governs starmap knowledge.
 */
@Entity('trade_post_database_entries')
@Index(['userId', 'tradePostId'], { unique: true })
export class TradePostDatabaseEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'int' })
  tradePostId: number;

  @ManyToOne(() => TradePost, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tradePostId' })
  tradePost?: TradePost;

  @CreateDateColumn()
  discoveredAt: Date;
}
