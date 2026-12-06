import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * sc-WP-CREW-5b: last XP grant per crew and event, for STU's per-event cooldown.
 * Millisecond class timestamp: TypeORM orders by the last 13 digits, this must follow EscapePodSpacecraft1796637600000.
 */
export class CrewEnhancementCooldowns1796724000000 implements MigrationInterface {
  name = 'CrewEnhancementCooldowns1796724000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "crew_enhancement_cooldowns" (
        "crewId" integer NOT NULL,
        "event" varchar NOT NULL,
        "grantedAt" timestamptz NOT NULL,
        CONSTRAINT "PK_crew_enhancement_cooldowns" PRIMARY KEY ("crewId", "event"),
        CONSTRAINT "FK_crew_enhancement_cooldowns_crew" FOREIGN KEY ("crewId") REFERENCES "crew"("id") ON DELETE CASCADE
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "crew_enhancement_cooldowns"`);
  }
}
