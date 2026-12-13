import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import {
  exportGameData,
  GAME_DATA_SYNCS,
  seedGameData,
} from '../modules/game-data/game-data-sync';
import { requireGameDataRoot } from './migrations/support/game-data-root';

/** `nx run backend:game-data-seed` and `nx run backend:game-data-export [--domain=x]`. */
async function main(): Promise<void> {
  loadEnv();
  const [command, ...args] = process.argv.slice(2);
  if (command !== 'seed' && command !== 'export') {
    throw new Error('Aufruf: game-data-cli seed | export [--domain=<bereich>]');
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL fehlt');
  const domain = args
    .find((arg) => arg.startsWith('--domain='))
    ?.slice('--domain='.length);
  const yamlRoot = requireGameDataRoot();
  const dataSource = await new DataSource({
    type: 'postgres',
    url,
    entities: GAME_DATA_SYNCS.flatMap((sync) => sync.entities),
    synchronize: false,
  }).initialize();
  try {
    if (command === 'seed') {
      await dataSource.transaction((manager) => seedGameData(manager, yamlRoot));
      console.log(`Spieldaten importiert aus ${yamlRoot}`);
    } else {
      const done = await exportGameData(dataSource.manager, yamlRoot, domain);
      console.log(`Exportiert nach ${yamlRoot}: ${done.join(', ') || 'nichts'}`);
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
