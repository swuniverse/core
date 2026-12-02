import { MigrationInterface, QueryRunner } from 'typeorm';

/** soc-AUD-12f: six position portraits per gender for submitted crew species (STU `CrewRaceGraphics`). */
export class AddCrewSpeciesGraphics20261202150000 implements MigrationInterface {
  name = 'AddCrewSpeciesGraphics20261202150000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE crew_species_graphics (
      "speciesId" integer NOT NULL REFERENCES crew_species(id) ON DELETE CASCADE,
      gender varchar(1) NOT NULL CHECK (gender IN ('m', 'w')),
      slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 6),
      png bytea NOT NULL,
      PRIMARY KEY ("speciesId", gender, slot))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE crew_species_graphics`);
  }
}
