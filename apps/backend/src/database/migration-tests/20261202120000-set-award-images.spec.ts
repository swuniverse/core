import { QueryRunner } from 'typeorm';
import { AWARD_CATALOG } from '../../modules/awards/award.catalog';
import { SetAwardImages20261202120000 } from '../migrations/20261202120000-set-award-images';

describe('SetAwardImages20261202120000', () => {
  const migration = new SetAwardImages20261202120000();
  const query = jest.fn();
  const runner = { query } as unknown as QueryRunner;

  beforeEach(() => query.mockClear());

  it('gives every catalog award its own artwork', async () => {
    const images = AWARD_CATALOG.map((award) => award.image);
    expect(new Set(images).size).toBe(AWARD_CATALOG.length);
    expect(images.every((image) => /^\/assets\/awards\/[A-Z_]+\.png$/.test(image))).toBe(true);

    await migration.up(runner);

    for (const award of AWARD_CATALOG) {
      expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE "awards" SET "image" = $2'), [award.key, award.image]);
    }
    expect(query).toHaveBeenCalledWith(expect.stringContaining("DATABASE\\_SYSTEMS\\_L%"), [
      '/assets/awards/DATABASE_COMPLETE.png',
      '/favicon.ico',
    ]);
  });

  it('restores the placeholder', async () => {
    await migration.down(runner);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('"key" = ANY($2)'), [
      '/favicon.ico',
      AWARD_CATALOG.map((award) => award.key),
    ]);
  });
});
