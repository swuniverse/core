import { Entity, PrimaryGeneratedColumn, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import { CrewRank } from '../../spacecraft/crew-rank';
import { CrewSpecies } from '../../spacecraft/entities/crew-species.entity';

export enum CrewType {
  COMMAND = 'COMMAND',
  SECURITY = 'SECURITY',
  SCIENCE = 'SCIENCE',
  TECHNICAL = 'TECHNICAL',
  NAVIGATION = 'NAVIGATION',
  CREWMAN = 'CREWMAN',
  CAPTAIN = 'CAPTAIN',
}

export enum CrewGender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  DIVERSE = 'DIVERSE',
}

@Entity('crew')
@Index(['userId'])
export class Crew {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  userId!: number;

  @Column({ type: 'varchar', default: CrewType.CREWMAN })
  type!: CrewType;

  @Column({ type: 'varchar', default: CrewGender.DIVERSE })
  gender!: CrewGender;

  @Column({ length: 255 })
  name!: string;

  @Column({ type: 'varchar', default: CrewRank.CADET })
  rank!: CrewRank;

  /** Defaults to the catalog Human (id 1) in the database. */
  @Column({ default: 1 })
  speciesId!: number;

  @ManyToOne(() => CrewSpecies)
  @JoinColumn({ name: 'speciesId' })
  species?: CrewSpecies;

  skills?: Array<{ position: CrewType; expertise: number }>;
}
