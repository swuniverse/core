import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CrewSpecies } from './crew-species.entity';

/** STU `UserCrewRace`: a species the player selected for new crew, with its chance (weight 1–100). */
@Entity('user_crew_species')
export class UserCrewSpecies {
  @PrimaryColumn()
  userId!: number;

  @PrimaryColumn()
  speciesId!: number;

  @Column({ type: 'smallint' })
  chance!: number;

  @ManyToOne(() => CrewSpecies, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'speciesId' })
  species?: CrewSpecies;
}
