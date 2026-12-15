import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isDeploymentPaused } from './deployment-maintenance';

export const DEPLOYMENT_MAINTENANCE_ERROR_CODE = 'DEPLOYMENT_MAINTENANCE';
const READINESS_PATH = '/api/health/ready';

@Injectable()
export class DeploymentMaintenanceGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<{
      method?: string;
      path?: string;
      originalUrl?: string;
      url?: string;
    }>();
    const requestPath =
      request.path ??
      (request.originalUrl ?? request.url ?? '').split('?', 1)[0];

    if (
      request.method === 'GET' &&
      requestPath === READINESS_PATH
    ) {
      return true;
    }
    if (!isDeploymentPaused()) return true;

    http.getResponse<{ setHeader?: (name: string, value: string) => void }>()
      ?.setHeader?.('Retry-After', '60');
    throw new ServiceUnavailableException({
      code: DEPLOYMENT_MAINTENANCE_ERROR_CODE,
      message: 'The application is paused for deployment maintenance.',
    });
  }
}
