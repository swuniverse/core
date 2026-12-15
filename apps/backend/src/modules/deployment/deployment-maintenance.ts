import {
  accessSync,
  constants,
  lstatSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';

/** Returns true whenever deployment maintenance is active or its state cannot be read safely. */
export function isDeploymentPaused(): boolean {
  const directory = process.env.DEPLOYMENT_STATE_DIR;
  if (directory === undefined) return false;

  try {
    const directoryStat = statSync(directory);
    if (!directoryStat.isDirectory()) return true;
    accessSync(directory, constants.R_OK);
    readdirSync(directory);

    try {
      lstatSync(join(directory, 'maintenance'));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return true;
      // The directory may have disappeared between the checks above and the marker lookup.
      const currentDirectory = statSync(directory);
      return !currentDirectory.isDirectory();
    }
  } catch {
    return true;
  }
}
