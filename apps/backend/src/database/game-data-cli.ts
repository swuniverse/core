import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import {
  exportGameData,
  seedGameData,
} from '../modules/game-data/game-data-sync';
import { requireGameDataRoot } from './migrations/support/game-data-root';
import {
  captureGameDataSnapshot,
  defaultGameDataSnapshotPath,
  writeGameDataSnapshot,
} from '../modules/game-data/game-data-snapshot';
import { parseGameDataCliOptions } from './game-data-cli-options';
import { resolve } from 'node:path';

/** `nx run backend:game-data-seed` and `nx run backend:game-data-export [--domain=x]`. */
async function main(): Promise<void> {
  loadEnv();
  const options = parseGameDataCliOptions(process.argv.slice(2));
  if (options.command === 'seed' && process.env.NODE_ENV === 'production')
    throw new Error(
      'Spieldaten-Seed ist ausschließlich für Entwicklung und CI vorgesehen',
    );
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL fehlt');
  const dataSource = await new DataSource({
    type: 'postgres',
    url,
    synchronize: false,
  }).initialize();
  try {
    if (options.command === 'seed') {
      const file = resolve(options.snapshot ?? defaultGameDataSnapshotPath());
      await seedGameData(dataSource.manager, file);
      console.log(`Spieldaten importiert aus DB-Snapshot ${file}`);
    } else if (options.command === 'snapshot') {
      const file = resolve(options.output ?? defaultGameDataSnapshotPath());
      writeGameDataSnapshot(
        file,
        await captureGameDataSnapshot(dataSource.manager),
      );
      console.log(`DB-Katalogsnapshot geschrieben: ${file}`);
    } else {
      const yamlRoot = resolve(options.outputDir ?? requireGameDataRoot());
      const done = await exportGameData(
        dataSource.manager,
        yamlRoot,
        options.domain,
      );
      console.log(
        `Exportiert nach ${yamlRoot}: ${done.join(', ') || 'nichts'}`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
