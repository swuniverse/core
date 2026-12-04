import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** Owning object of a message target, e.g. the alliance of a forum topic. */
export class AddMessageTargetParent20261201150000 implements MigrationInterface {
  name = 'AddMessageTargetParent20261201150000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('messages', 'targetParentId'))) {
      await queryRunner.addColumn(
        'messages',
        new TableColumn({
          name: 'targetParentId',
          type: 'integer',
          isNullable: true,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('messages', 'targetParentId')) {
      await queryRunner.dropColumn('messages', 'targetParentId');
    }
  }
}
