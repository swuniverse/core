import { MigrationInterface, QueryRunner } from 'typeorm';
import { seedCrewSpeciesCatalog } from '../crew-species-catalog';

/** soc-AUD-12e: crew species (STU `stu_crew_race`) and the player's choice (STU `stu_user_crew_race`). */
export class AddCrewSpecies20261202140000 implements MigrationInterface {
  name = 'AddCrewSpecies20261202140000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE crew_species (
      id serial PRIMARY KEY,
      name varchar(255) NOT NULL,
      factions jsonb NOT NULL DEFAULT '[]',
      chance smallint NOT NULL CHECK (chance BETWEEN 1 AND 100),
      "maleRatio" smallint NOT NULL CHECK ("maleRatio" BETWEEN 0 AND 100),
      standard boolean NOT NULL DEFAULT false,
      "creatorUserId" integer REFERENCES users(id) ON DELETE SET NULL,
      shared boolean NOT NULL DEFAULT false,
      accepted boolean NOT NULL DEFAULT false,
      "moderatedByUserId" integer REFERENCES users(id) ON DELETE SET NULL,
      "rejectionReason" text,
      "graphicsVersion" integer NOT NULL DEFAULT 0)`);
    await seedCrewSpeciesCatalog(q);
    await q.query(`ALTER TABLE crew ADD COLUMN "speciesId" integer NOT NULL DEFAULT 1 REFERENCES crew_species(id)`);
    await q.query(`UPDATE crew SET "speciesId" = 7 FROM users
      WHERE users.id = crew."userId" AND users.faction = 'GALACTIC_EMPIRE'`);
    await q.query(`CREATE TABLE user_crew_species (
      "userId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      "speciesId" integer NOT NULL REFERENCES crew_species(id) ON DELETE CASCADE,
      chance smallint NOT NULL CHECK (chance BETWEEN 1 AND 100),
      PRIMARY KEY ("userId", "speciesId"))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE user_crew_species`);
    await q.query(`ALTER TABLE crew DROP COLUMN "speciesId"`);
    await q.query(`DROP TABLE crew_species`);
  }
}
