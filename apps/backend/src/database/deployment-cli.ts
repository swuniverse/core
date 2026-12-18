import { readFileSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import dataSource from './typeorm-migration.config';
import { verifyRegisteredMigrations } from './production-startup';
import { captureDeploymentState, compareDeploymentState, deploymentStateHash, verifyDeploymentCatalog, type DeploymentState } from './deployment-verification';

async function main() {
  // stdout is machine-readable evidence; application loader logs must not corrupt it.
  Logger.overrideLogger(false);
  const [command, baseline] = process.argv.slice(2);
  if (!['check', 'capture', 'verify', 'compare'].includes(command) ||
      (['verify', 'compare'].includes(command) && !baseline)) throw new Error('Ungültiger Deployment-Prüfaufruf');
  await dataSource.initialize();
  try {
    if (command === 'check') {
      await verifyRegisteredMigrations(dataSource);
      console.log('Migrationen vollständig');
    } else if (command === 'capture') {
      console.log(JSON.stringify(await captureDeploymentState(dataSource)));
    } else {
      const expected = JSON.parse(readFileSync(baseline, 'utf8')) as DeploymentState;
      compareDeploymentState(expected, await captureDeploymentState(dataSource));
      const catalogHash = command === 'verify' ? await verifyDeploymentCatalog(dataSource) : undefined;
      const stateHash = deploymentStateHash(await captureDeploymentState(dataSource, true));
      console.log(JSON.stringify({ status: 'ok', catalogHash, stateHash }));
    }
  } finally { await dataSource.destroy(); }
}
// Messages name tables only, never row data.
main().catch((error: unknown) => {
  console.error('Deployment-Datenbankprüfung fehlgeschlagen: ' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
