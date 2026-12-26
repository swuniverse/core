import { classes } from '../game-data/testing/real-game-data';
import { FrontMissionShipsService } from './front-mission-ships.service';

describe('FrontMissionShipsService', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [1, 'IDENTIFY', 'EMPIRE_', 4],
    [1, 'SUPPLY', 'REBEL_', 5],
    [2, 'IDENTIFY', 'REBEL_', 4],
    [2, 'SUPPLY', 'EMPIRE_', 5],
  ] as const)('varies the classes for faction %s, %s within the game catalog', async (faction, kind, prefix, count) => {
    const spawnPrivateShip = jest.fn(async (_input: { hullKey: string; name: string }) => ({ id: 5 }));
    const ships = new FrontMissionShipsService({ spawnPrivateShip } as never);
    const random = jest.spyOn(Math, 'random');
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      random.mockReturnValue(i / 20);
      const { targetName } = await ships.spawn({} as never, { user: 1, faction, kind, locationId: 9 });
      const { hullKey, name } = spawnPrivateShip.mock.calls[i][0];
      seen.add(hullKey);
      // The real name of the unknown ship is only revealed by the scan.
      expect(name).toBe(kind === 'SUPPLY' ? targetName : 'Unbekanntes Schiff');
    }
    expect(seen.size).toBe(count);
    for (const key of seen) {
      expect(key.startsWith(prefix)).toBe(true);
      expect(classes.find((c) => c.key === key)?.category).toBe('FREIGHTER');
    }
  });
});
