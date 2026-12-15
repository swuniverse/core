import { writeFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import source from './typeorm-migration.config';

class ManifestSource extends DataSource {
  async names(): Promise<string[]> {
    await this.buildMetadatas();
    return this.migrations.map(row => row.name ?? row.constructor.name);
  }
}

new ManifestSource(source.options).names().then(names => {
  if (!names.length || new Set(names).size !== names.length) throw new Error('Ungültiges Migrationsmanifest');
  writeFileSync(process.env.MIGRATION_MANIFEST_OUTPUT ?? 'dist/required-migrations.json', JSON.stringify(names) + '\n');
}).catch(() => { console.error('Migrationsmanifest konnte nicht erstellt werden'); process.exitCode = 1; });
