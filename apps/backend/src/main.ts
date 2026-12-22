import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { deploymentMaintenanceMiddleware } from './modules/deployment/deployment-maintenance.middleware';
import { verifyProductionStartup } from './database/production-startup';

async function bootstrap() {
  await verifyProductionStartup();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Trust only explicitly listed upstream proxies, never arbitrary forwarded headers.
  const proxies = process.env.MULTI_ACCOUNT_TRUSTED_PROXIES?.split(',').map(p => p.trim()).filter(Boolean);
  if (process.env.MULTI_ACCOUNT_IP === 'true' && proxies?.length) app.set('trust proxy', proxies);
  const jsonBodyLimit = process.env.JSON_BODY_LIMIT || '50mb';
  app.useBodyParser('json', { limit: jsonBodyLimit });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  // Express CORS can answer OPTIONS before Nest guards; install the gate first.
  app.use(deploymentMaintenanceMiddleware);
  app.enableCors({
    origin: process.env.CORS_ORIGIN || true,
    credentials: true,
  });

  const port = process.env.PORT || 3001;
  await app.listen(port, process.env.BIND_HOST || '0.0.0.0');
  Logger.log(`Application running on http://localhost:${port}/api`);
}

bootstrap();
