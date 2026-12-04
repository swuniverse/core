import { Column, Entity, PrimaryColumn } from 'typeorm';

/** One 51×52 PNG portrait of a crew species: gender `m`/`w`, slot 1–6 = position (STU image type). */
@Entity('crew_species_graphics')
export class CrewSpeciesGraphic {
  @PrimaryColumn()
  speciesId!: number;

  @PrimaryColumn({ type: 'varchar', length: 1 })
  gender!: 'm' | 'w';

  @PrimaryColumn({ type: 'smallint' })
  slot!: number;

  @Column({ type: 'bytea' })
  png!: Buffer;
}
