import { isDeploymentPaused } from './deployment-maintenance';

/** Runs before CORS, including preflight requests and routes without Nest guards. */
export function deploymentMaintenanceMiddleware(
  request: { method: string; path: string },
  response: { setHeader(name: string, value: string): void; status(code: number): { json(value: unknown): void } },
  next: () => void,
): void {
  if (request.method === 'GET' && request.path === '/api/health/ready') return next();
  if (!isDeploymentPaused()) return next();
  response.setHeader('Retry-After', '60');
  response.status(503).json({ code: 'DEPLOYMENT_MAINTENANCE', message: 'Das Spiel wird aktualisiert.' });
}
