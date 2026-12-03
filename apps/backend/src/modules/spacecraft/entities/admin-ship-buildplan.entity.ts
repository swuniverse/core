import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ShipModuleSelection } from '@swuniverse/shared';

@Entity('admin_ship_buildplans')
@Index(['name'], { unique: true })
export class AdminShipBuildplan {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 255 })
  name: string;

  @Column()
  shipClassId: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  moduleSelections: ShipModuleSelection[];

  /**
   * The standard plan of its class: what the shops sell and the hangar and spawns use. One per class and variant
   * (unique index in the migration), found by this flag and never by its name.
   */
  @Column({ default: false })
  isStandard: boolean;

  /** Variant of the standard plan (for example KARTOGRAF), null for the plain standard configuration. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  variant: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
