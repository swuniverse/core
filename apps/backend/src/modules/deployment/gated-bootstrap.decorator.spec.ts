import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { GatedBootstrap } from './gated-bootstrap.decorator';

const previousStateDirectory = process.env.DEPLOYMENT_STATE_DIR;
let stateDirectory: string | undefined;
let releaseFirstJob: (() => void) | undefined;
let fakeTimers = false;

function pauseDeployment(): string {
  stateDirectory = mkdtempSync(join(tmpdir(), 'gated-bootstrap-'));
  process.env.DEPLOYMENT_STATE_DIR = stateDirectory;
  writeFileSync(join(stateDirectory, 'maintenance'), 'paused');
  return stateDirectory;
}

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 8; index++) await Promise.resolve();
}

describe('GatedBootstrap', () => {
  afterEach(async () => {
    releaseFirstJob?.();
    releaseFirstJob = undefined;

    if (stateDirectory) {
      rmSync(join(stateDirectory, 'maintenance'), { force: true });
      if (fakeTimers) await jest.advanceTimersByTimeAsync(5_000);
      rmSync(stateDirectory, { recursive: true, force: true });
    }
    if (fakeTimers) jest.useRealTimers();
    fakeTimers = false;

    if (previousStateDirectory === undefined) {
      delete process.env.DEPLOYMENT_STATE_DIR;
    } else {
      process.env.DEPLOYMENT_STATE_DIR = previousStateDirectory;
    }
    stateDirectory = undefined;
    jest.restoreAllMocks();
  });

  it('queues paused hooks without work and drains them serially once the marker clears', async () => {
    const directory = pauseDeployment();
    jest.useFakeTimers();
    fakeTimers = true;
    const calls: string[] = [];
    const firstGate = new Promise<void>((resolve) => {
      releaseFirstJob = resolve;
    });

    class StartupHooks {
      @GatedBootstrap()
      async first(): Promise<void> {
        calls.push('first-start');
        await firstGate;
        calls.push('first-end');
      }

      @GatedBootstrap()
      async second(): Promise<void> {
        calls.push('second');
      }
    }

    const hooks = new StartupHooks();
    await expect(hooks.first()).resolves.toBeUndefined();
    await expect(hooks.second()).resolves.toBeUndefined();
    expect(calls).toEqual([]);
    expect(jest.getTimerCount()).toBe(1);

    rmSync(join(directory, 'maintenance'));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(calls).toEqual(['first-start']);

    releaseFirstJob?.();
    releaseFirstJob = undefined;
    await flushMicrotasks();

    expect(calls).toEqual(['first-start', 'first-end', 'second']);
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(calls).toEqual(['first-start', 'first-end', 'second']);
  });

  it('runs an unpaused hook directly and preserves its original result', () => {
    const directory = mkdtempSync(join(tmpdir(), 'gated-bootstrap-open-'));
    stateDirectory = directory;
    process.env.DEPLOYMENT_STATE_DIR = directory;
    const result = Promise.resolve('initialized');

    class StartupHook {
      @GatedBootstrap()
      onModuleInit(): Promise<string> {
        return result;
      }
    }

    expect(new StartupHook().onModuleInit()).toBe(result);
  });

  it('logs a generic error and continues with later deferred hooks', async () => {
    const directory = pauseDeployment();
    jest.useFakeTimers();
    fakeTimers = true;
    const errorLogger = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const completed: string[] = [];

    class StartupHooks {
      @GatedBootstrap()
      async failing(): Promise<void> {
        throw new Error('private database details');
      }

      @GatedBootstrap()
      async following(): Promise<void> {
        completed.push('following');
      }
    }

    const hooks = new StartupHooks();
    await hooks.failing();
    await hooks.following();
    rmSync(join(directory, 'maintenance'));
    await jest.advanceTimersByTimeAsync(1_000);

    expect(completed).toEqual(['following']);
    expect(errorLogger).toHaveBeenCalledWith(
      'A deferred deployment bootstrap job failed.',
    );
    expect(JSON.stringify(errorLogger.mock.calls)).not.toContain(
      'private database details',
    );
    expect(jest.getTimerCount()).toBe(0);
  });
});
