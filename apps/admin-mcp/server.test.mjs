import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { analyze } from './analysis.mjs';
const args = {
  layerId: 1,
  rebel: { x: 1, y: 0 },
  empire: { x: 7, y: 0 },
  excludedSystemIds: [5],
};
test('Unpassierbare Felder trennen beide Seiten', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7].map((cx) => ({
    cx,
    cy: 0,
    system_id: cx,
    passable: cx !== 4,
    factionZone: cx === 1 ? 'REBEL' : cx === 7 ? 'EMPIRE' : 'NEUTRAL',
  }));
  assert.equal(analyze(rows, args).rejected.unreachable, 4);
  assert.throws(
    () => analyze(rows, { ...args, rebel: args.empire }),
    /Startfeld/,
  );
});
async function connect(t, url) {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['server.mjs'],
      env: { SWU_MCP_READER_URL: url },
    }),
  );
  t.after(() => c.close());
  return c;
}
test('Nur zwei Lesetools, kein impliziter DB-Zugriff', async (t) => {
  const c = await connect(t, '');
  const { tools } = await c.listTools();
  assert.equal(tools.length, 2);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  assert.ok(
    (await c.callTool({ name: 'get_map_summary', arguments: { layerId: 1 } }))
      .isError,
  );
});
const url = process.env.SWU_TEST_URL;
test('Postgres über MCP mit Testkarte', { skip: !url }, async (t) => {
  const c = await connect(t, url);
  async function call(name, params) {
    const result = await c.callTool({ name, arguments: params });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  assert.deepEqual(await call('get_map_summary', { layerId: 1 }), {
    fields: 7,
    systems: 7,
    portFields: 1,
  });
  const result = await call('find_strategic_systems', args);
  assert.deepEqual(
    result.candidates.map((r) => r.id),
    [4, 2, 6],
  );
  assert.deepEqual(result.rejected, { zone: 2, port: 1, excluded: 1 });
});
