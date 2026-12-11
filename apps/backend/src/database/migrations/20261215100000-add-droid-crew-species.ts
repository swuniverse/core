import { MigrationInterface, QueryRunner } from 'typeorm';
import { seedCrewSpeciesCatalog } from '../crew-species-catalog';

/** Droids as crew; databases set up before the catalog listed them still miss the species. */
export class AddDroidCrewSpecies20261215100000 implements MigrationInterface {
  name = 'AddDroidCrewSpecies20261215100000';

  async up(q: QueryRunner): Promise<void> {
    await seedCrewSpeciesCatalog(q);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE crew SET "speciesId" = 1 WHERE "speciesId" = 0`);
    await q.query(`DELETE FROM crew_species WHERE id = 0`);
  }
}
