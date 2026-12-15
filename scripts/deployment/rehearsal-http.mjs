import { request } from 'node:http';

/** Contact only local Caddy while preserving its configured virtual host. */
export function readRehearsalSite(path, { port = 80, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    // Node 24 fetch ignores an overridden Host header; http.request sends it.
    const outgoing = request({
      hostname: '127.0.0.1', port, path, method: 'GET',
      headers: { Host: 'swuniverse.net' }, signal: AbortSignal.timeout(timeoutMs),
    }, incoming => {
      const chunks = [];
      incoming.on('data', chunk => chunks.push(chunk));
      incoming.on('error', reject);
      incoming.on('end', () => resolve({
        status: incoming.statusCode,
        headers: incoming.headers,
        body: Buffer.concat(chunks),
      }));
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}
