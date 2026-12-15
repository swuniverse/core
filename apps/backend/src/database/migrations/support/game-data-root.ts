import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Default destination of the optional YAML archive export (GAME_DATA_PATH
 * wins). Runtime readers, historical migrations and the JSON seed never use it.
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
