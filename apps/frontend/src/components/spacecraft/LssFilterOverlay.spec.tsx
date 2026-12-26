import { render, screen, waitFor } from '@testing-library/react';
import type { SpacecraftLssMode } from '@swuniverse/shared';
import { FrontAccess } from '../starmap/FrontAccess';
import { LssMap, type LocalMapContext, type LocalMapGalaxy, type LocalMapSystem } from './LssMap';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ api: { get } }));

const front = { systemId: 7, name: 'Taris', cx: 12, cy: 10, status: 'REBEL', score: 70, lastChange: null };
const context = (lssMode: SpacecraftLssMode) => ({ layerId: 2, lssMode }) as LocalMapContext;
const galaxy = (lssMode: SpacecraftLssMode): LocalMapGalaxy => ({
  mode: 'galaxy',
  shipX: 10,
  shipY: 10,
  sensorRange: 1,
  canEnterSystem: false,
  canLeaveSystem: false,
  context: context(lssMode),
  fields: [9, 10, 11].flatMap((cy) =>
    [9, 10, 11].map((cx) => ({
      id: cy * 100 + cx,
      cx,
      cy,
      isPassable: cx !== 11 || cy !== 9,
      fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Weltraum' },
    })),
  ),
});
const system = (lssMode: SpacecraftLssMode, systemId = 7): LocalMapSystem => ({
  mode: 'system',
  shipX: 1,
  shipY: 1,
  sensorRange: 0,
  systemId,
  systemName: 'Taris',
  canEnterSystem: false,
  canLeaveSystem: false,
  context: context(lssMode),
  fields: [{ id: 1, sx: 1, sy: 1, isPassable: false, fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Weltraum' } }],
});
const show = (map: LocalMapGalaxy | LocalMapSystem, unlocked = true) =>
  render(
    <FrontAccess.Provider value={unlocked}>
      <LssMap localMap={map} navTarget={null} onFieldClick={vi.fn()} />
    </FrontAccess.Provider>,
  );
const marks = (container: HTMLElement, name: string) =>
  Array.from(container.querySelectorAll(`[data-${name}]`)).map((mark) => mark.getAttribute(`data-${name}`));

beforeEach(() => {
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/starmap/layers/2/front') return [front];
    if (path === '/starmap/layers') return [{ id: 2, sectorSize: 10 }];
    if (path === '/starmap/layers/2/influence/0/0')
      return [
        { cx: 10, cy: 10, sourceType: 'PLAYER', sourceId: 1, strength: 5, color: '#00ff00' },
        { cx: 10, cy: 10, sourceType: 'PLAYER', sourceId: 2, strength: 9, color: '#ff0000' },
      ];
    return [];
  });
});

it('draws nothing and asks for nothing while the filter is off', () => {
  show(galaxy('DISABLED'));
  expect(screen.queryByTestId('lss-filter')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

it('marks impassable fields in space and in systems', () => {
  const { container, unmount } = show(galaxy('IMPASSABLE'));
  expect(marks(container, 'impassable')).toEqual(['11:9']);
  unmount();
  expect(marks(show(system('IMPASSABLE')).container, 'impassable')).toEqual(['1:1']);
});

it('shows the strongest owner of every sector in range', async () => {
  const { container } = show(galaxy('TERRITORY'));
  await waitFor(() => expect(marks(container, 'territory')).toEqual(['10:10']));
  expect(container.querySelector('[data-territory] rect')?.getAttribute('fill')).toBe('#ff0000');
  expect(get.mock.calls.filter(([path]) => String(path).includes('/influence/'))).toHaveLength(4);
});

it('outlines a front that reaches into the sensor range', async () => {
  const { container } = show(galaxy('FRONT'));
  await waitFor(() => expect(container.querySelector('[data-testid="lss-filter"] path')).toBeTruthy());
});

it('keeps the front hidden until it is unlocked', () => {
  show(galaxy('FRONT'), false);
  expect(screen.queryByTestId('lss-filter')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

it('names control and score inside a front system', async () => {
  const { unmount } = show(system('FRONT'));
  expect(await screen.findByText(/Rebellenallianz kontrolliert/)).toBeTruthy();
  expect(screen.getByText('+70')).toBeTruthy();
  unmount();
  show(system('FRONT', 8));
  expect(await screen.findByText('Dieses System ist kein Frontsystem.')).toBeTruthy();
});
