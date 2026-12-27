import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Translations of the German catalog texts; the source text itself is the key, like in the interface. */
export class CatalogTranslations20270117090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE catalog_translations (
      locale varchar(8) NOT NULL,
      source text NOT NULL,
      text text NOT NULL,
      PRIMARY KEY (locale, source)
    )`);
    await q.query(
      `INSERT INTO catalog_translations (locale, source, text) SELECT 'en', key, value FROM jsonb_each_text($1::jsonb)`,
      [readFileSync(join(__dirname, 'catalog-translations-en.json'), 'utf8')],
    );
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE catalog_translations');
  }
}
