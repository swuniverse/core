import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import type { LandedShip } from '../landed-ship';
import { Spacecraft } from './spacecraft.entity';

@Entity('cargo_items')
@Unique(['spacecraftId', 'commodityId'])
export class CargoItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  spacecraftId: number;

  @ManyToOne(() => Spacecraft, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'spacecraftId' })
  spacecraft: Spacecraft;

  @Column()
  commodityId: number;

  @Column({ default: 0 })
  amount: number;

  /** Hull goods only: the ships among `amount` that landed here. The others are new hulls. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  landedShips: LandedShip[];
}
