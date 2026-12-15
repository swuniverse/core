import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';

export const DB_EXPORT_MARKER = 'swu-db-export';

export function writeGameDataYaml(
  yamlRoot: string,
  file: string,
  body: Record<string, unknown>,
): void {
  const content = yaml.dump(
    Object.assign({ generatedFrom: DB_EXPORT_MARKER }, body, {
      generatedFrom: DB_EXPORT_MARKER,
    }),
    { lineWidth: -1, noRefs: true },
  );
  fs.mkdirSync(path.dirname(path.join(yamlRoot, file)), { recursive: true });
  fs.writeFileSync(path.join(yamlRoot, file), content);
}
