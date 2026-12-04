import { QueryRunner } from 'typeorm';
import { AddMessageTargetParent20261201150000 } from './20261201150000-add-message-target-parent';

describe('AddMessageTargetParent20261201150000', () => {
  it('adds the target parent column once and removes it again', async () => {
    const existing = new Set<string>();
    const queryRunner = {
      hasColumn: jest.fn(async (_table: string, column: string) => existing.has(column)),
      addColumn: jest.fn(async (_table: string, column: { name: string }) => {
        existing.add(column.name);
      }),
      dropColumn: jest.fn(async (_table: string, column: string) => {
        existing.delete(column);
      }),
    } as unknown as QueryRunner;
    const migration = new AddMessageTargetParent20261201150000();

    await migration.up(queryRunner);
    await migration.up(queryRunner);
    expect(queryRunner.addColumn).toHaveBeenCalledTimes(1);

    await migration.down(queryRunner);
    expect(queryRunner.dropColumn).toHaveBeenCalledWith('messages', 'targetParentId');
  });
});
