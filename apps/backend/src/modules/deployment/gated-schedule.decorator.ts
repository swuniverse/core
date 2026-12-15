import {
  Cron as ScheduleCron,
  Interval as ScheduleInterval,
  Timeout as ScheduleTimeout,
} from '@nestjs/schedule';
import { isDeploymentPaused } from './deployment-maintenance';

function gateScheduledMethod(scheduleDecorator: MethodDecorator): MethodDecorator {
  const gatedDecorator = (
    target: object,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor | void => {
    const original = descriptor.value as (...args: unknown[]) => unknown;
    if (typeof original !== 'function') return descriptor;

    descriptor.value = function (this: unknown, ...args: unknown[]) {
      if (isDeploymentPaused()) return undefined;
      return original.apply(this, args);
    };

    return scheduleDecorator(
      target,
      propertyKey,
      descriptor as TypedPropertyDescriptor<(...args: unknown[]) => unknown>,
    );
  };
  return gatedDecorator as MethodDecorator;
}

export function GatedCron(
  cronTime: Parameters<typeof ScheduleCron>[0],
  options?: Parameters<typeof ScheduleCron>[1],
): MethodDecorator {
  return gateScheduledMethod(ScheduleCron(cronTime, options));
}

export function GatedInterval(timeout: number): MethodDecorator;
export function GatedInterval(name: string, timeout: number): MethodDecorator;
export function GatedInterval(
  nameOrTimeout: string | number,
  timeout?: number,
): MethodDecorator {
  return gateScheduledMethod(
    typeof nameOrTimeout === 'string'
      ? ScheduleInterval(nameOrTimeout, timeout as number)
      : ScheduleInterval(nameOrTimeout),
  );
}

export function GatedTimeout(timeout: number): MethodDecorator;
export function GatedTimeout(name: string, timeout: number): MethodDecorator;
export function GatedTimeout(
  nameOrTimeout: string | number,
  timeout?: number,
): MethodDecorator {
  return gateScheduledMethod(
    typeof nameOrTimeout === 'string'
      ? ScheduleTimeout(nameOrTimeout, timeout as number)
      : ScheduleTimeout(nameOrTimeout),
  );
}
