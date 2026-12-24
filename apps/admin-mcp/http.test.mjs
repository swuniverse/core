import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { listener } from './http.mjs';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';

test('HTTP-Zugriff und MCP-Handshake', async (t) => {
  const token = randomBytes(32).toString('hex');
  const server = listener(
    token,
    { connectionString: process.env.SWU_TEST_URL || 'unused' },
    null,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = new URL('http://127.0.0.1:' + server.address().port + '/mcp');
  const headers = { Authorization: 'Bearer ' + token };
  const check = async (extra) =>
    (await fetch(url, { headers: { ...headers, ...extra } })).status;
  assert.equal(await check({ Origin: 'https://evil.invalid' }), 403);
  const client = new Client({ name: 'remote-test', version: '1' });
  assert.equal(await check({ Authorization: 'Bearer wrong' }), 401);
  assert.equal(await check({}), 405);
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers },
  });
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length, 11);
  if (process.env.SWU_TEST_URL) {
    const summary = await client.callTool({
      name: 'get_map_summary',
      arguments: { layerId: 1 },
    });
    assert.equal(JSON.parse(summary.content[0].text).fields, 7);
  }
  await client.close();
});
