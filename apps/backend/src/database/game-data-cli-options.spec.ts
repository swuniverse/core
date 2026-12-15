import { parseGameDataCliOptions } from './game-data-cli-options';

it('selects a JSON snapshot for the seed and a standalone file for capture', () => {
  expect(
    parseGameDataCliOptions(['seed', '--snapshot=/tmp/catalog.json']),
  ).toEqual({ command: 'seed', snapshot: '/tmp/catalog.json' });
  expect(
    parseGameDataCliOptions(['snapshot', '--output=/tmp/new/catalog.json']),
  ).toEqual({ command: 'snapshot', output: '/tmp/new/catalog.json' });
});

it('retains existing export domains and allows a standalone archive directory', () => {
  expect(
    parseGameDataCliOptions([
      'export',
      '--domain=ship_building',
      '--output-dir=/tmp/archive',
    ]),
  ).toEqual({
    command: 'export',
    domain: 'ship_building',
    outputDir: '/tmp/archive',
  });
  expect(parseGameDataCliOptions(['export'])).toEqual({ command: 'export' });
});

it.each([
  ['seed', '--domain=ship_building'],
  ['seed', '--snapshot='],
  ['snapshot', '--output-dir=/tmp/x'],
  ['export', '--outputdir=/tmp/x'],
  ['export', '--domain=unknown'],
  ['export', '--domain=fabrication', '--domain=fabrication'],
  ['snapshot', '--output=/tmp/a', '--output=/tmp/b'],
  ['import'],
])(
  'rejects invalid options before they can select a database or destination: %j',
  (...args) => {
    expect(() => parseGameDataCliOptions(args)).toThrow();
  },
);
