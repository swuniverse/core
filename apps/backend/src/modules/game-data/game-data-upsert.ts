import type { EntityManager } from 'typeorm';

/** Upserts on `keys`; rows whose values are unchanged are not written, so a second run changes nothing. */
export async function upsert(
  manager: EntityManager,
  table: string,
  keys: string[],
  columns: string[],
  rows: object[],
): Promise<void> {
  if (!rows.length) return;
  const q = (column: string) => `"${column}"`;
  const all = [...keys, ...columns].map(q).join(', ');
  await manager.query(
    `INSERT INTO ${q(table)} AS t (${all})
     SELECT ${all} FROM jsonb_populate_recordset(NULL::${q(table)}, $1::jsonb)
     ON CONFLICT (${keys.map(q).join(', ')}) DO UPDATE
       SET ${columns.map((c) => `${q(c)} = EXCLUDED.${q(c)}`).join(', ')}
       WHERE (${columns.map((c) => `t.${q(c)}`).join(', ')})
         IS DISTINCT FROM (${columns.map((c) => `EXCLUDED.${q(c)}`).join(', ')})`,
    [JSON.stringify(rows)],
  );
}
