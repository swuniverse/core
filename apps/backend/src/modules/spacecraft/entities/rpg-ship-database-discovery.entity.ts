import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../auth/user.entity';
import { RpgShipDatabaseEntry } from './rpg-ship-database-entry.entity';

/** A player's discovery of an RPG ship database entry, made by scanning the ship. */
@Entity('rpg_ship_database_discoveries')
@Index(['userId', 'entryId'], { unique: true })
export class RpgShipDatabaseDiscovery {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'int' })
  entryId: number;

  @ManyToOne(() => RpgShipDatabaseEntry, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'entryId' })
  entry?: RpgShipDatabaseEntry;

  @CreateDateColumn()
  discoveredAt: Date;
}
