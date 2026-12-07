import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * sc-WP-CREW-5f: STU `stu_skill_enhancement_log`, one row per XP grant and per promotion.
 * Millisecond class timestamp: must follow CrewEnhancementCooldowns1796724000000.
 */
export class CrewEnhancementLog1796810400000 implements MigrationInterface {
  name = 'CrewEnhancementLog1796810400000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "crew_enhancement_log" (
        "id" SERIAL PRIMARY KEY,
        "crewId" integer NOT NULL,
        "event" varchar NULL,
        "position" varchar NULL,
        "amount" integer NOT NULL,
        "expertiseSum" integer NOT NULL,
        "crewName" varchar NOT NULL,
        "shipName" varchar NOT NULL,
        "promotion" varchar NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "FK_crew_enhancement_log_crew" FOREIGN KEY ("crewId") REFERENCES "crew"("id") ON DELETE CASCADE
      )
    `);
    await runner.query(`CREATE INDEX "IDX_crew_enhancement_log_crew" ON "crew_enhancement_log" ("crewId", "id" DESC)`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "crew_enhancement_log"`);
  }
}
