import { MigrationInterface, QueryRunner } from 'typeorm';

/** soc-AUD-12d: own crew rank names per player (STU `stu_user_crew_rank`). */
export class AddUserCrewRanks20261202130000 implements MigrationInterface {
  name = 'AddUserCrewRanks20261202130000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE user_crew_ranks (
      "userId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rank varchar(32) NOT NULL,
      name varchar(64) NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
      PRIMARY KEY ("userId", rank))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE user_crew_ranks`);
  }
}
