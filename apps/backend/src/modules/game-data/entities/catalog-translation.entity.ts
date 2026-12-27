import type { Locale } from '@swuniverse/shared';
import { Column, Entity, PrimaryColumn } from 'typeorm';

/** One catalog text in another language. The German text is the key, so renaming it asks for a new translation. */
@Entity('catalog_translations')
export class CatalogTranslation {
  @PrimaryColumn({ type: 'varchar', length: 8 })
  locale: Locale;

  @PrimaryColumn({ type: 'text' })
  source: string;

  @Column({ type: 'text' })
  text: string;
}
