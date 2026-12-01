import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropHolonetPostPin20261201130000 implements MigrationInterface {
  name = 'DropHolonetPostPin20261201130000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "holonet_posts" DROP COLUMN IF EXISTS "isPinned"');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "holonet_posts" ADD COLUMN IF NOT EXISTS "isPinned" boolean NOT NULL DEFAULT false');
  }
}
