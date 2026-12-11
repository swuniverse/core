import { MigrationInterface, QueryRunner } from 'typeorm';

/** Machtpunkte: jeder aktive Jedi- bzw. Sith-Tempel bringt einen pro Tick. */
export class AddUserForcePoints20261217100000 implements MigrationInterface {
  name = 'AddUserForcePoints20261217100000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "users" ADD COLUMN "forcePoints" integer NOT NULL DEFAULT 0`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "users" DROP COLUMN "forcePoints"`);
  }
}
