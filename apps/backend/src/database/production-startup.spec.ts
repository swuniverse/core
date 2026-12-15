import { assertMigrationHistory, verifyRegisteredMigrations } from './production-startup';

describe('production startup migration fence', () => {
  const name = 'CatalogRoots1798621200000';
  const row = { name, timestamp: '1798621200000' };
  it('accepts precisely executed migration identities', () => {
    expect(() => assertMigrationHistory([name], [row])).not.toThrow();
  });
  it('rejects pending, duplicate and conflicting timestamps', () => {
    for (const rows of [[], [row, row], [{ ...row, timestamp: '261230090000' }]])
      expect(() => assertMigrationHistory([name], rows)).toThrow('vor Backend-Start');
    expect(() => assertMigrationHistory([], [row])).toThrow('manifest');
  });
  it('never writes schema or history when the history table is absent', async () => {
    const query = jest.fn().mockRejectedValue(new Error('history missing'));
    await expect(verifyRegisteredMigrations({ migrations: [{ name }], query } as never)).rejects.toThrow('history missing');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toMatch(/^SELECT /);
  });
  it('rejects a newer DB while preserving unrelated older history', () => {
    expect(() => assertMigrationHistory([name], [row, { name: 'HistoricalExtension', timestamp: '1' }])).not.toThrow();
    expect(() => assertMigrationHistory([name], [row, { name: 'FutureMigration', timestamp: '1798880400000' }])).toThrow('neuer');
  });
});
