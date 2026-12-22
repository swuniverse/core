import { Logger } from '@nestjs/common';
import { Monitor, recordFlow } from './monitor';
import { MultiController } from './controller';

test('capture is opt-in and does not expose a reusable browser or network identifier', async () => {
  const query = jest.fn().mockResolvedValue([]);
  const monitor = new Monitor({ query } as never);
  const cookie = jest.fn();
  const req = {
    headers: { cookie: '' },
    res: { cookie },
    ip: '192.0.2.1',
    secure: true,
  };
  monitor.record(req as never, 1, 'Login');
  expect(query).not.toHaveBeenCalled();
  expect(cookie).not.toHaveBeenCalled();
  monitor.setActive(true);
  monitor.record(req as never, 1, 'Login');
  const [name, value, options] = cookie.mock.calls[0];
  expect(options).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
  });
  req.headers.cookie = name + '=' + value;
  monitor.record(req as never, 2, 'Login');
  expect(cookie).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][1][2]).toBe(query.mock.calls[1][1][2]);
  expect(JSON.stringify(query.mock.calls)).not.toContain(value.split('.')[0]);
  expect(JSON.stringify(query.mock.calls)).not.toContain(req.ip);
});
test('only cross-owner transfers are recorded and logging failure is isolated', async () => {
  const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  const query = jest.fn().mockRejectedValue(new Error('offline'));
  const db = { query } as never;
  recordFlow(db, 1, 1, 2, 10);
  recordFlow(db, null, 1, 2, 10);
  recordFlow(db, 2, 1, 4, 50, 'Torpedos');
  await new Promise((r) => setImmediate(r));
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][1]).toEqual([2, 1, 4, 50, 'Torpedos']);
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});
test('rejects reversed pairs, self applications and unsafe thresholds before writing', async () => {
  const api = new MultiController(new Monitor({} as never));
  const req = { user: { sub: 1 } };
  await expect(api.apply(req, { player: 1, note: 'Test' })).rejects.toThrow(
    'Ungültige Eingabe',
  );
  await expect(
    api.review(req, { a: 2, b: 1, action: 'Offen', note: 'Test' }),
  ).rejects.toThrow('Ungültige Eingabe');
  await expect(
    api.settings(req, {
      enabled: true,
      devices: true,
      economy: true,
      days: 20,
      seconds: 10,
      switches: 2,
      alert: 10,
      critical: 15,
    }),
  ).rejects.toThrow('Ungültige Eingabe');
});
