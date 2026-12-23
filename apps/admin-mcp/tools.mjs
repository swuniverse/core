import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { analyze } from './analysis.mjs';
const sql = readFileSync(new URL('./map.sql', import.meta.url), 'utf8');
export function createServer(database = process.env.SWU_MCP_READER_URL) {
  const server = new McpServer({ name: 'swu-analyst', version: '0.1.0' });
  const id = z.number().int().positive().max(2147483647);
  const point = z.object({ x: z.int(), y: z.int() });
  function register(name, description, params, compute) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: { layerId: id, ...params },
        annotations: { readOnlyHint: true },
      },
      async (args) => {
        const reply = (value, isError = false) => ({
          content: [{ type: 'text', text: JSON.stringify(value) }],
          isError,
        });
        const connectionString = database;
        if (!connectionString) return reply('SWU_MCP_READER_URL fehlt', true);
        const client = new pg.Client({
          ...(typeof database === 'string' ? { connectionString } : database),
          connectionTimeoutMillis: 3000,
        });
        try {
          await client.connect();
          await client.query('BEGIN READ ONLY');
          await client.query("SET LOCAL statement_timeout = '5s'");
          const { rows } = await client.query(sql, [args.layerId]);
          await client.query('COMMIT');
          if (!rows.length || rows.length > 100000)
            return reply('Ebene leer oder über 100000 Felder', true);
          return reply(compute(rows, args));
        } catch (e) {
          return reply(
            e.message?.startsWith('Startfeld prüfen:')
              ? e.message
              : 'Kartenabfrage fehlgeschlagen. Verbindung, Schema und Leserechte prüfen.',
            true,
          );
        } finally {
          await client.end();
        }
      },
    );
  }
  register(
    'get_map_summary',
    'Zählt Felder, Systeme und neutrale Hafenfelder je Ebene.',
    {},
    (rows) => ({
      fields: rows.length,
      systems: rows.filter((r) => r.system_id).length,
      portFields: rows.filter((r) => r.neutral_port).length,
    }),
  );
  register(
    'find_strategic_systems',
    'M1-Vorauswahl nach Distanzdifferenz ab zwei Fraktionsfeldern. Start- und Schutzsysteme explizit ausschließen.',
    { rebel: point, empire: point, excludedSystemIds: z.array(id).max(10000) },
    analyze,
  );
  return server;
}
