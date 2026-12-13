import { requireGameDataRoot } from './game-data-root';

describe('requireGameDataRoot', () => {
  const previous = process.env.GAME_DATA_PATH;
  afterEach(() => {
    if (previous === undefined) delete process.env.GAME_DATA_PATH;
    else process.env.GAME_DATA_PATH = previous;
  });

  it('returns an existing game-data directory', () => {
    process.env.GAME_DATA_PATH = __dirname;
    expect(requireGameDataRoot()).toBe(__dirname);
  });

  it('aborts with a clear message when the submodule is missing', () => {
    process.env.GAME_DATA_PATH = '/does/not/exist/game-data/data';
    expect(() => requireGameDataRoot()).toThrow(
      /Spieldaten nicht gefunden: \/does\/not\/exist.*git submodule update --init game-data/,
    );
  });
});
