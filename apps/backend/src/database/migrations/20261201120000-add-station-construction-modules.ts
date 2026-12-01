import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStationConstructionModules20261201120000 implements MigrationInterface {
  name = 'AddStationConstructionModules20261201120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "spacecraft"
        ADD COLUMN IF NOT EXISTS "constructionModuleCommodityIds" jsonb NOT NULL DEFAULT '[]'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "spacecraft"
        DROP COLUMN IF EXISTS "constructionModuleCommodityIds"
    `);
  }
}
