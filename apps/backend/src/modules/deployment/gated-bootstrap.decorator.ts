import { Logger } from '@nestjs/common';
import { isDeploymentPaused } from './deployment-maintenance';

type DeferredBootstrapWork = () => Promise<unknown>;

const deferredWork: DeferredBootstrapWork[] = [];
const logger = new Logger('DeploymentBootstrap');
let retryTimer: NodeJS.Timeout | undefined;
let draining = false;

export function deferDeploymentBootstrap(work: DeferredBootstrapWork): void {
  deferredWork.push(work);
  if (retryTimer) return;

  retryTimer = setInterval(() => {
    void runDeferredBootstrapJobs();
  }, 1_000);
  retryTimer.unref();
}

async function runDeferredBootstrapJobs(): Promise<void> {
  if (draining || isDeploymentPaused()) return;
  draining = true;

  try {
    while (deferredWork.length > 0 && !isDeploymentPaused()) {
      const work = deferredWork.shift();
      if (!work) continue;

      try {
        await work();
      } catch {
        logger.error('A deferred deployment bootstrap job failed.');
      }
    }
  } finally {
    draining = false;
    if (deferredWork.length === 0 && retryTimer) {
      clearInterval(retryTimer);
      retryTimer = undefined;
    }
  }
}

export function GatedBootstrap(): MethodDecorator {
  const decorator = (
    _target: object,
    _propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor => {
    const original = descriptor.value as (...args: unknown[]) => unknown;
    if (typeof original !== 'function') return descriptor;

    descriptor.value = function (this: unknown, ...args: unknown[]) {
      if (!isDeploymentPaused()) return original.apply(this, args);

      deferDeploymentBootstrap(async () => {
        await original.apply(this, args);
      });
      return Promise.resolve();
    };

    return descriptor;
  };

  return decorator as MethodDecorator;
}
