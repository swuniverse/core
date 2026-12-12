import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CrewTransferQuoteDto, SpacecraftCrewManagementMemberDto } from '@swuniverse/shared';
import { CrewSelectionTransfer } from './CrewSelectionTransfer';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const crewman = (id: number, name: string, extra: Partial<SpacecraftCrewManagementMemberDto> = {}): SpacecraftCrewManagementMemberDto => ({
  id, name, type: 'CREWMAN', gender: 'MALE', position: null, rank: 'CADET', rankLabel: 'Kadett', speciesLabel: 'Mensch',
  portraitUrl: null, expertise: [], promotion: null, ...extra,
});

const quote = (): CrewTransferQuoteDto => ({
  available: true,
  reason: null,
  maximum: 2,
  source: {
    type: 'COLONY', id: 3, name: 'Kolonie Alpha', crew: 2, ownCrew: 2, minimum: 0, capacity: 10,
    shipClassId: null, shipClassKey: null, planet: { classId: 201, name: null, objectType: null },
    members: [crewman(1, 'Wedge', { expertise: [{ position: 'CAPTAIN', amount: 1440 }] }), crewman(2, 'Biggs')],
    positions: [],
  },
  target: {
    type: 'SHIP', id: 7, name: 'Y-Frachter', crew: 0, ownCrew: 0, minimum: 0, capacity: 102,
    shipClassId: 4, shipClassKey: 'Y', planet: null, members: [],
    positions: [
      { slot: 'CAPTAIN', target: 1 },
      { slot: 'CREWMAN', target: null },
    ],
  },
});

const renderDialog = () =>
  render(<CrewSelectionTransfer source={{ type: 'COLONY', id: 3 }} target={{ type: 'SHIP', id: 7 }} onTransfer={vi.fn()} />);

beforeEach(() => {
  apiMocks.get.mockReset().mockResolvedValue(quote());
  apiMocks.post.mockReset().mockResolvedValue({ amount: 1, message: 'Die Kolonie Alpha hat 1 Crewman zu der Y-Frachter transferiert.' });
});

it('stages crewmen onto positions of the other side, counts them and resets', async () => {
  renderDialog();

  expect(await screen.findByText('Kommandierender Offizier: 1.440 XP')).toBeTruthy();
  expect(screen.getByText('Crew: 0 / 102')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Wedge auswählen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Crew hier zuweisen: Kommandierender Offizier (Y-Frachter)' }));

  expect(screen.getByText('Crew: 1 / 102')).toBeTruthy();
  expect(screen.getByText('1 / 1')).toBeTruthy();
  // The captain seat is full now.
  fireEvent.click(screen.getByRole('button', { name: 'Biggs auswählen' }));
  expect((screen.getByRole('button', { name: 'Crew hier zuweisen: Kommandierender Offizier (Y-Frachter)' }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));
  expect(screen.getByText('Crew: 0 / 102')).toBeTruthy();
});

it('sends only the moved crewmen with their position as one transfer', async () => {
  renderDialog();

  fireEvent.click(await screen.findByRole('button', { name: 'Wedge auswählen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Crew hier zuweisen: Kommandierender Offizier (Y-Frachter)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Transferieren' }));

  await waitFor(() =>
    expect(apiMocks.post).toHaveBeenCalledWith('/transfer', {
      source: { type: 'COLONY', id: 3 },
      target: { type: 'SHIP', id: 7 },
      isUnload: true,
      transferType: 'CREW',
      amount: 1,
      crew: [{ crewId: 1, slot: 'CAPTAIN' }],
    }),
  );
  expect(apiMocks.get).toHaveBeenCalledTimes(2);
});
