import { createServer as httpServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from './tools.mjs';

export function listener(token, database, host = 'mcp.swuniverse.net') {
  if (!/^[a-f0-9]{64}$/.test(token) || !database)
    throw Error('MCP-Konfiguration fehlt');
  const expected = Buffer.from('Bearer ' + token);
  let active = 0;
  return httpServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      const stop = (status) => {
        res.writeHead(status);
        res.end();
      };
      res.setHeader('Cache-Control', 'no-store');
      if (req.url != '/mcp') return stop(404);
      const authority = host ?? '127.0.0.1:' + req.socket.localPort;
      if (
        req.headers.host !== authority ||
        (req.headers.origin !== undefined &&
          req.headers.origin !== 'https://' + authority)
      )
        return stop(403);
      const auth = Buffer.from(req.headers.authorization ?? '');
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        return stop(401);
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return stop(405);
      }
      if (active >= 3) return stop(429);
      active++;
      const server = createServer(database);
      res.once('close', () => {
        active--;
        void server.close().catch(() => {
          console.error('MCP-Server konnte nicht geschlossen werden.');
        });
      });
      try {
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        await server.connect(transport);
        await transport.handleRequest(req, res);
      } catch {
        if (!res.headersSent) stop(500);
        else res.end();
      }
    },
  );
}
