import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PanelCrew } from './PanelCrew';
import type { ColonyDetailV2 } from '../types';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../services/api', () => ({ api: apiMocks }));

const crew = {
  assignedToColony: 3, localLimit: 10, inTraining: 0, globalLimit: 10, remainingGlobal: 7, trainableNow: 1, trainingQueue: [],
} as unknown as NonNullable<ColonyDetailV2['crew']>;
const orbitShips = [{ id: 8, name: 'Falke', crew: 0, crewRequired: 2, crewMax: 6 }] as unknown as ColonyDetailV2['orbitShips'];

it('opens the generic crew transfer with the colony as acting source (STU "Zu Schiff beamen")', async () => {
  apiMocks.get.mockImplementation(async (path: string) =>
    path.startsWith('/transfer/quote')
      ? {
          available: true, reason: null, maximum: 3,
          source: { type: 'COLONY', id: 3, name: 'Kolonie Bespin', crew: 3, ownCrew: 3, minimum: 0, capacity: 10 },
          target: { type: 'SHIP', id: 8, name: 'Falke', crew: 0, ownCrew: 0, minimum: 2, capacity: 6 },
        }
      : [],
  );
  apiMocks.post.mockResolvedValue({ amount: 3, message: 'Die Kolonie Bespin hat 3 Crewman zu der Falke transferiert.' });
  const transferred = vi.fn();
  render(
    <PanelCrew crew={crew} orbitShips={orbitShips} colonyId={3} onQueueCrewTraining={vi.fn()} onCrewTransferred={transferred} onDisassembleShip={vi.fn()} />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Crew zur Falke transferieren' }));
  expect(await screen.findByRole('dialog', { name: 'Crew transferieren' })).toBeTruthy();
  expect(apiMocks.get).toHaveBeenCalledWith(
    '/transfer/quote?transferType=CREW&sourceType=COLONY&sourceId=3&targetType=SHIP&targetId=8&isUnload=true',
  );
  fireEvent.click(await screen.findByRole('button', { name: 'max' }));
  await waitFor(() => expect(transferred).toHaveBeenCalled());
  expect(apiMocks.post).toHaveBeenCalledWith('/transfer', expect.objectContaining({ amount: 3, isUnload: true }));
});
