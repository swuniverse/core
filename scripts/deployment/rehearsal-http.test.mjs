import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { readRehearsalSite } from './rehearsal-http.mjs';

async function localServer(t, handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return server.address().port;
}

test('rehearsal HTTP reaches only loopback and sends the configured Caddy Host header', async t => {
  const html = '<!doctype html><html><body>compiled frontend</body></html>';
  let received;
  const port = await localServer(t, (request, response) => {
    received = { host: request.headers.host, path: request.url, address: request.socket.localAddress };
    if (request.headers.host !== 'swuniverse.net') {
      // Caddy can return an empty 200 when no virtual host matches.
      response.writeHead(200).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
  });
  const result = await readRehearsalSite('/', { port });
  assert.deepEqual(received, { host: 'swuniverse.net', path: '/', address: '127.0.0.1' });
  assert.equal(result.status, 200);
  assert.equal(result.body.toString('utf8'), html);
});

test('rehearsal HTTP preserves binary graphics and cache headers', async t => {
  const graphic = Buffer.from([71, 73, 70, 56, 57, 97, 0, 255, 128]);
  const port = await localServer(t, (request, response) => {
    assert.equal(request.headers.host, 'swuniverse.net');
    assert.equal(request.url, '/assets/planets/205.gif');
    response.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'public, max-age=86400' });
    response.write(graphic.subarray(0, 4));
    response.end(graphic.subarray(4));
  });
  const result = await readRehearsalSite('/assets/planets/205.gif', { port });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, graphic);
  assert.match(result.headers['cache-control'], /max-age=86400/);
});

test('rehearsal HTTP retains failed status and response body for diagnostics', async t => {
  const port = await localServer(t, (_request, response) => {
    response.writeHead(503).end('deployment maintenance');
  });
  const result = await readRehearsalSite('/', { port });
  assert.equal(result.status, 503);
  assert.equal(result.body.toString('utf8'), 'deployment maintenance');
});

test('rehearsal HTTP aborts a request whose server does not respond', async t => {
  const port = await localServer(t, () => {});
  await assert.rejects(readRehearsalSite('/', { port, timeoutMs: 100 }), { name: 'AbortError' });
});
