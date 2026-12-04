import { Column, CreateDateColumn, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Spacecraft } from './spacecraft.entity';

/**
 * STU database entry of category "RPG-Schiffe" (`Spacecraft::database_id`): an admin attaches
 * it to one ship; it outlives the ship and the admin's removal once someone discovered it.
 */
@Entity('rpg_ship_database_entries')
export class RpgShipDatabaseEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', nullable: true, unique: true })
  spacecraftId: number | null;

  @OneToOne(() => Spacecraft, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'spacecraftId' })
  spacecraft?: Spacecraft | null;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @CreateDateColumn()
  createdAt: Date;
}
