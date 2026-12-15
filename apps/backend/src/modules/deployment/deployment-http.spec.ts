import { Controller, Get, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploymentMaintenanceMiddleware } from './deployment-maintenance.middleware';
import { ReadinessController } from './readiness.controller';

@Controller('probe')
class ProbeController {
  @Get() get() { return { status: 'ok' }; }
  @Post() post() { return { status: 'ok' }; }
}

describe('deployment HTTP boundary before CORS', () => {
  it('blocks requests and OPTIONS, keeps readiness reachable, and resumes without restarting', async () => {
    const previous = process.env.DEPLOYMENT_STATE_DIR;
    const directory = mkdtempSync(join(tmpdir(), 'swu-http-gate-'));
    process.env.DEPLOYMENT_STATE_DIR = directory;
    const module = await Test.createTestingModule({
      controllers: [ProbeController, ReadinessController],
      providers: [{ provide: DataSource, useValue: { query: jest.fn().mockResolvedValue([{ value: 1 }]) } }],
    }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(deploymentMaintenanceMiddleware);
    app.enableCors({ origin: true });
    try {
      await app.listen(0, '127.0.0.1');
      const url = await app.getUrl();
      writeFileSync(join(directory, 'maintenance'), 'paused');
      for (const method of ['GET', 'POST', 'OPTIONS']) {
        const response = await fetch(url + '/api/probe', { method, headers: { origin: 'https://example.test', 'access-control-request-method': 'POST' } });
        expect(response.status).toBe(503);
        expect(response.headers.get('retry-after')).toBe('60');
      }
      expect((await fetch(url + '/api/health/ready')).status).toBe(200);
      rmSync(join(directory, 'maintenance'));
      expect((await fetch(url + '/api/probe')).status).toBe(200);
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
      if (previous === undefined) delete process.env.DEPLOYMENT_STATE_DIR;
      else process.env.DEPLOYMENT_STATE_DIR = previous;
    }
  });
});
