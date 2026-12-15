import { verifyRelease, verifyAssets } from './release-files.mjs';
const [directory, expected, assets] = process.argv.slice(2);
try {
  const manifest = await verifyRelease(directory, expected);
  if (assets) await verifyAssets(assets, manifest);
  console.log('Release vollständig geprüft: ' + manifest.releaseId);
} catch (error) { console.error(error.message); process.exitCode = 1; }
