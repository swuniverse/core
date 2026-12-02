import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Faction } from '@swuniverse/shared';

/** STU `CrewRace`: a crew species, either from the fixed catalog (`standard`) or submitted by a player. */
@Entity('crew_species')
export class CrewSpecies {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  factions!: Faction[];

  /** Default chance (weight 1–100) when a player selects it. */
  @Column({ type: 'smallint' })
  chance!: number;

  @Column({ type: 'smallint' })
  maleRatio!: number;

  @Column({ default: false })
  standard!: boolean;

  @Column({ type: 'integer', nullable: true })
  creatorUserId!: number | null;

  @Column({ default: false })
  shared!: boolean;

  @Column({ default: false })
  accepted!: boolean;

  @Column({ type: 'integer', nullable: true })
  moderatedByUserId!: number | null;

  @Column({ type: 'text', nullable: true })
  rejectionReason!: string | null;

  @Column({ default: 0 })
  graphicsVersion!: number;
}
