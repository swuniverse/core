import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../auth/user.entity';
import type { CrewType } from '../../colony/entities/crew.entity';
import type { CrewRank } from '../../spacecraft/crew-rank';

/**
 * STU `OrionAuction`: one droid for sale at the Hutt post. The droid becomes crew only once it is sold.
 * The current bid is held in full, so nobody but the highest bidder has anything at stake.
 */
@Entity('droid_auctions')
@Index(['completedAt', 'endsAt'])
@Check('CHK_droid_auctions_amount', '"amount" >= 0 AND ("bidderId" IS NULL) = ("amount" = 0)')
export class DroidAuction {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar' })
  rank!: CrewRank;

  @Column({ type: 'jsonb' })
  skills!: Array<{ position: CrewType; expertise: number }>;

  /** Bids are paid in this commodity; `null` is prestige. */
  @Column({ type: 'int', nullable: true })
  wantCommodityId!: number | null;

  /** The highest bidder, after the end the winner. */
  @Column({ type: 'int', nullable: true })
  bidderId!: number | null;

  @ManyToOne(() => User, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'bidderId' })
  bidder?: User | null;

  @Column({ type: 'int', default: 0 })
  amount!: number;

  @Column({ type: 'timestamptz' })
  startsAt!: Date;

  @Column({ type: 'timestamptz' })
  endsAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt!: Date | null;
}
