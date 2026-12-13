import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Finds `game-data/data` of the submodule (GAME_DATA_PATH wins). Used by
 * first migrations of DB game-data areas, the seed and the export. Aborts
 * with a clear message if the submodule is not checked out.
 */
export function requireGameDataRoot(): string {
  const root =
    process.env.GAME_DATA_PATH ?? join(process.cwd(), 'game-data/data');
  if (!existsSync(root)) {
    throw new Error(
      `Spieldaten nicht gefunden: ${root}. Submodul auschecken ` +
        '(git submodule update --init game-data) oder GAME_DATA_PATH setzen.',
    );
  }
  return root;
}
