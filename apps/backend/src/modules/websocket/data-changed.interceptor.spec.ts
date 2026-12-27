import { ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { DataChangedInterceptor } from './data-changed.interceptor';

describe('DataChangedInterceptor', () => {
  const run = async (request: object, result = of('ok') as ReturnType<typeof of>) => {
    const gateway = { emitToUser: jest.fn() };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    await lastValueFrom(
      new DataChangedInterceptor(gateway as never).intercept(context, { handle: () => result }),
    ).catch(() => undefined);
    return gateway.emitToUser;
  };
  const write = { method: 'POST', path: '/api/spacecraft/1/cargo/load', user: { sub: 7 } };

  it('tells the acting player about a saved action', async () => {
    expect(await run(write)).toHaveBeenCalledWith(7, 'DATA_CHANGED', {});
  });

  it.each([
    ['reads', { ...write, method: 'GET' }],
    ['anonymous requests', { ...write, user: undefined }],
    ['token refreshes', { ...write, path: '/api/auth/refresh' }],
  ])('stays silent for %s', async (_name, request) => {
    expect(await run(request)).not.toHaveBeenCalled();
  });

  it('stays silent when the action fails', async () => {
    expect(await run(write, throwError(() => new Error('no')) as never)).not.toHaveBeenCalled();
  });
});
