import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubspaceAnalysisStartedAt20261219090000 implements MigrationInterface {
  name = 'AddSubspaceAnalysisStartedAt20261219090000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "spacecraft" ADD COLUMN IF NOT EXISTS "subspaceAnalysisStartedAt" timestamp`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "spacecraft" DROP COLUMN IF EXISTS "subspaceAnalysisStartedAt"`,
    );
  }
}
