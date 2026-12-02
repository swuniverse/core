import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../../auth/user.entity';
import { CrewRank } from '../crew-rank';

/** STU `UserCrewRank`: a player's own name for one crew rank. */
@Entity('user_crew_ranks')
export class UserCrewRank {
  @PrimaryColumn()
  userId!: number;

  @PrimaryColumn({ type: 'varchar', length: 32 })
  rank!: CrewRank;

  @Column({ type: 'varchar', length: 64 })
  name!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;
}
