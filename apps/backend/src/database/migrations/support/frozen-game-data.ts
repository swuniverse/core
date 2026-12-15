import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueryRunner } from 'typeorm';

export function loadFrozenGameData(domain: 'ship-building' | 'fabrication') {
  const { keys, statements } = JSON.parse(
    readFileSync(join(__dirname, `${domain}-v1.json`), 'utf8'),
  ) as { keys: string[]; statements: [string, unknown[]?][] };
  return {
    keys,
    async import(runner: QueryRunner) {
      for (const [sql, parameters] of statements) {
        await runner.query(sql, parameters);
      }
    },
  };
}
