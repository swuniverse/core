import { MigrationInterface, QueryRunner } from 'typeorm';

/** STU database category 2 "RPG-Schiffe": admin entries on single ships, discovered by scanning them. */
export class AddRpgShipDatabaseEntries20261203100000 implements MigrationInterface {
  name = 'AddRpgShipDatabaseEntries20261203100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "rpg_ship_database_entries" (
        "id" SERIAL NOT NULL,
        "spacecraftId" integer,
        "name" character varying(100) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_rpg_ship_database_entries_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_rpg_ship_database_entries_spacecraft" UNIQUE ("spacecraftId"),
        CONSTRAINT "FK_rpg_ship_database_entries_spacecraft" FOREIGN KEY ("spacecraftId") REFERENCES "spacecraft"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "rpg_ship_database_discoveries" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "entryId" integer NOT NULL,
        "discoveredAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_rpg_ship_database_discoveries_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_rpg_ship_database_discoveries_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_rpg_ship_database_discoveries_entry" FOREIGN KEY ("entryId") REFERENCES "rpg_ship_database_entries"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "IDX_rpg_ship_database_discoveries_user_entry" ON "rpg_ship_database_discoveries" ("userId", "entryId")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "rpg_ship_database_discoveries"');
    await queryRunner.query('DROP TABLE "rpg_ship_database_entries"');
  }
}
