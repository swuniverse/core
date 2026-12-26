import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  io: vi.fn(),
  token: vi.fn(),
  notifyLive: vi.fn(),
  setLiveOffline: vi.fn(),
}));
vi.mock('socket.io-client', () => ({ io: mocks.io }));
vi.mock('./api', () => ({ getFreshAccessToken: mocks.token }));
vi.mock('./live', () => ({
  notifyLive: mocks.notifyLive,
  setLiveOffline: mocks.setLiveOffline,
}));

import { connectSocket, disconnectSocket } from './socket';

describe('socket', () => {
  let handlers: Record<string, (value?: unknown) => void>;
  let socket: { connected: boolean; connect: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    handlers = {};
    socket = Object.assign(
      { connected: false, connect: vi.fn() },
      {
        on: (event: string, handler: () => void) => (handlers[event] = handler),
        onAny: (handler: () => void) => (handlers['*'] = handler),
        disconnect: vi.fn(),
      },
    );
    mocks.io.mockReturnValue(socket);
  });
  afterEach(() => {
    disconnectSocket();
    vi.useRealTimers();
  });

  it('shares one connection, also while it is still connecting', () => {
    expect(connectSocket()).toBe(connectSocket());
    expect(mocks.io).toHaveBeenCalledTimes(1);
  });

  it('asks for a valid token on every connection attempt', async () => {
    connectSocket();
    const { auth } = mocks.io.mock.calls[0][1];
    for (const token of ['first', 'renewed']) {
      mocks.token.mockResolvedValueOnce(token);
      const send = vi.fn();
      auth(send);
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ token }));
    }
  });

  it('connects again after the server closed the connection', () => {
    connectSocket();
    handlers.disconnect('io server disconnect');
    vi.advanceTimersByTime(5_000);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('reloads the views after a stable connection only', () => {
    connectSocket();
    handlers.connect();
    vi.advanceTimersByTime(1_000);
    expect(mocks.notifyLive).not.toHaveBeenCalled();
    socket.connected = true;
    handlers.connect();
    vi.advanceTimersByTime(1_000);
    expect(mocks.notifyLive).toHaveBeenCalledTimes(1);
  });

  it('reloads the views on game events, but leaves the tick to the page reload', () => {
    connectSocket();
    handlers['*']('TICK');
    expect(mocks.notifyLive).not.toHaveBeenCalled();
    handlers['*']('MESSAGE_RECEIVED');
    expect(mocks.notifyLive).toHaveBeenCalledTimes(1);
  });
});
