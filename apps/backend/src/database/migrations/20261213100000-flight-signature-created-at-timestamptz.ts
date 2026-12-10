import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `createdAt` is filled by `now()` in the DB session zone, but node-pg reads a zoneless
 * timestamp in the Node zone: signature ages were off by the zone difference.
 * Existing rows were written by a UTC session; converting with an explicit zone keeps
 * them right even when the DB already runs in the game zone (docker-compose `timezone`).
 * Millisecond class timestamp: must follow NewsUpdatedAt1796896800000.
 */
export class FlightSignatureCreatedAtTimestamptz1796983200000 implements MigrationInterface {
  name = 'FlightSignatureCreatedAtTimestamptz1796983200000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "flight_signatures" ALTER COLUMN "createdAt" TYPE timestamptz USING "createdAt" AT TIME ZONE 'UTC'`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "flight_signatures" ALTER COLUMN "createdAt" TYPE timestamp USING "createdAt" AT TIME ZONE 'UTC'`,
    );
  }
}
