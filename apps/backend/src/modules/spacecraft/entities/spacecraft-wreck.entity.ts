import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { SpaceLocation } from '../../starmap/entities/space-location.entity';

@Entity('spacecraft_wrecks')
@Index(['locationId'])
export class SpacecraftWreck {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  formerShipClassId: number;

  @Column({ type: 'int' })
  locationId: number;

  @ManyToOne(() => SpaceLocation, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'locationId' })
  location: SpaceLocation;

  @Column()
  hull: number;

  @Column({ default: 0 })
  crewCount: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  cargo: Array<{ commodityId: number; amount: number }>;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  modules: Array<{ commodityId: number; amount: number }>;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  torpedoes: Array<{
    torpedoTypeId: number;
    commodityId: number;
    amount: number;
  }>;

  /**
   * Gesetzt = privates Trümmerfeld (Auftrag des Hutten): nur dieser Spieler sieht und birgt es, es zerfällt
   * nicht. Null = normales Wrack.
   */
  @Column({ type: 'int', nullable: true })
  ownerUserId: number | null;

  @CreateDateColumn()
  createdAt: Date;
}
