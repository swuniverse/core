import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import {
  SCHEDULE_CRON_OPTIONS,
  SCHEDULE_INTERVAL_OPTIONS,
  SCHEDULE_TIMEOUT_OPTIONS,
} from '@nestjs/schedule/dist/schedule.constants';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { GameGateway } from '../websocket/game.gateway';
import { isDeploymentPaused } from './deployment-maintenance';
import {
  DEPLOYMENT_MAINTENANCE_ERROR_CODE,
  DeploymentMaintenanceGuard,
} from './deployment-maintenance.guard';
import {
  GatedCron,
  GatedInterval,
  GatedTimeout,
} from './gated-schedule.decorator';
import { ReadinessController } from './readiness.controller';

const originalStateDir = process.env.DEPLOYMENT_STATE_DIR;
let stateDirectories: string[] = [];

function createStateDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'deployment-gate-'));
  stateDirectories.push(directory);
  process.env.DEPLOYMENT_STATE_DIR = directory;
  return directory;
}

function createContext(request: Record<string, unknown>, setHeader = jest.fn()) {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ setHeader }),
    }),
  } as unknown as ExecutionContext;
}

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !/\.(?:spec|int-spec|test)\.ts$/.test(entry.name)
    ) {
      return [path];
    }
    return [];
  });
}

describe('deployment maintenance gate', () => {
  afterEach(() => {
    if (originalStateDir === undefined) delete process.env.DEPLOYMENT_STATE_DIR;
    else process.env.DEPLOYMENT_STATE_DIR = originalStateDir;
    for (const directory of stateDirectories) {
      rmSync(directory, { recursive: true, force: true });
    }
    stateDirectories = [];
    jest.restoreAllMocks();
  });

  it('is unpaused locally and fails closed when configured state is missing', () => {
    delete process.env.DEPLOYMENT_STATE_DIR;
    expect(isDeploymentPaused()).toBe(false);

    const missingDirectory = join(tmpdir(), `deployment-state-missing-${Date.now()}`);
    process.env.DEPLOYMENT_STATE_DIR = missingDirectory;
    expect(isDeploymentPaused()).toBe(true);

    const directory = createStateDirectory();
    expect(isDeploymentPaused()).toBe(false);
    rmSync(directory, { recursive: true, force: true });
    expect(isDeploymentPaused()).toBe(true);
  });

  it('blocks ordinary and admin requests with 503 while allowing only readiness GET', () => {
    const directory = createStateDirectory();
    writeFileSync(join(directory, 'maintenance'), 'paused');
    const guard = new DeploymentMaintenanceGuard();
    const setHeader = jest.fn();

    const blockedRequests = [
      ...['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((method) => ({
        method,
        path: '/api/colonies',
      })),
      { method: 'GET', path: '/api/admin/users', user: { isAdmin: true } },
      { method: 'GET', path: '/api/health/ready/wrong' },
      { method: 'POST', path: '/api/health/ready' },
    ];
    for (const request of blockedRequests) {
      try {
        guard.canActivate(createContext(request, setHeader));
        throw new Error('expected request to be blocked');
      } catch (error) {
        expect(error).toBeInstanceOf(ServiceUnavailableException);
        const exception = error as ServiceUnavailableException;
        expect(exception.getStatus()).toBe(503);
        expect(exception.getResponse()).toEqual(
          expect.objectContaining({ code: DEPLOYMENT_MAINTENANCE_ERROR_CODE }),
        );
      }
    }

    expect(setHeader).toHaveBeenCalledTimes(blockedRequests.length);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '60');
    expect(
      guard.canActivate(
        createContext({ method: 'GET', path: '/api/health/ready' }, setHeader),
      ),
    ).toBe(true);
  });

  it('pauses WebSocket clients before JWT verification', () => {
    const directory = createStateDirectory();
    writeFileSync(join(directory, 'maintenance'), 'paused');
    const jwt = { verify: jest.fn() } as unknown as JwtService;
    const gateway = new GameGateway(jwt);
    const client = {
      handshake: { auth: { token: 'token' }, headers: {} },
      disconnect: jest.fn(),
    } as unknown as Socket;

    gateway.handleConnection(client);

    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(jwt.verify).not.toHaveBeenCalled();
  });

  it('checks the database before reporting readiness and selects the release id', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const controller = new ReadinessController({ query } as never);
    const priorRelease = process.env.RELEASE_ID;
    const priorVersion = process.env.APP_VERSION;
    process.env.RELEASE_ID = 'release-7';
    process.env.APP_VERSION = 'app-6';

    try {
      await expect(controller.ready()).resolves.toEqual({
        status: 'ok',
        release: 'release-7',
      });
      expect(query).toHaveBeenCalledWith('SELECT 1');
      delete process.env.RELEASE_ID;
      await expect(controller.ready()).resolves.toEqual({
        status: 'ok',
        release: 'app-6',
      });
      delete process.env.APP_VERSION;
      await expect(controller.ready()).resolves.toEqual({
        status: 'ok',
        release: 'dev',
      });
      query.mockRejectedValueOnce(new Error('database unavailable'));
      await expect(controller.ready()).rejects.toMatchObject({
        status: 503,
      });
    } finally {
      if (priorRelease === undefined) delete process.env.RELEASE_ID;
      else process.env.RELEASE_ID = priorRelease;
      if (priorVersion === undefined) delete process.env.APP_VERSION;
      else process.env.APP_VERSION = priorVersion;
    }
  });

  it('suppresses all scheduled callbacks while paused and resumes them afterward', () => {
    const directory = createStateDirectory();
    const calls = jest.fn();
    class ScheduledWork {
      @GatedCron('0 * * * * *', {
        timeZone: 'Europe/Berlin',
        waitForCompletion: true,
      })
      cron() {
        calls('cron');
      }

      @GatedInterval('heartbeat', 10_000)
      interval() {
        calls('interval');
      }

      @GatedTimeout(25)
      timeout() {
        calls('timeout');
      }
    }
    const work = new ScheduledWork();

    work.cron();
    work.interval();
    work.timeout();
    expect(calls).toHaveBeenCalledTimes(3);

    writeFileSync(join(directory, 'maintenance'), 'paused');
    work.cron();
    work.interval();
    work.timeout();
    expect(calls).toHaveBeenCalledTimes(3);

    rmSync(join(directory, 'maintenance'));
    work.cron();
    work.interval();
    work.timeout();
    expect(calls).toHaveBeenCalledTimes(6);

    expect(Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, work.cron)).toEqual({
      cronTime: '0 * * * * *',
      timeZone: 'Europe/Berlin',
      waitForCompletion: true,
    });
    expect(Reflect.getMetadata(SCHEDULE_INTERVAL_OPTIONS, work.interval)).toEqual({
      timeout: 10_000,
    });
    expect(Reflect.getMetadata(SCHEDULE_TIMEOUT_OPTIONS, work.timeout)).toEqual({
      timeout: 25,
    });
  });

  it('uses gated decorators in every service that defines scheduled work', () => {
    let gatedCount = 0;
    for (const file of sourceFiles(join(__dirname, '..'))) {
      const source = fs.readFileSync(file, 'utf8');
      gatedCount += source.match(/@Gated(?:Cron|Interval|Timeout)\s*\(/g)?.length ?? 0;
      expect(source).not.toMatch(/@(Cron|Interval|Timeout)\s*\(/);
    }
    expect(gatedCount).toBeGreaterThanOrEqual(10);
  });
});
