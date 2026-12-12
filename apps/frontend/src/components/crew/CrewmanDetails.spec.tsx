import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { DatabaseCrewmanDetailsDto } from '@swuniverse/shared';
import { CrewmanDetails } from './CrewmanDetails';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const details = (overrides: Partial<DatabaseCrewmanDetailsDto['member']> = {}): DatabaseCrewmanDetailsDto => ({
  member: {
    id: 5, name: 'Wedge', rank: 'LIEUTENANT_COMMANDER', rankLabel: 'Oberleutnant', speciesLabel: 'Mensch', portraitUrl: null,
    rankExpertise: 5000, highestExpertise: 100000, skills: [], position: null, positionLabel: null,
    location: { type: 'COLONY', id: 3, name: 'Yavin', own: true, shipClassId: null, shipClassKey: null, sector: null, planet: { classId: 201, name: null, objectType: null } },
    inEscapePod: false, onForeignStation: false, onForeignStationInactive: false,
    gender: 'MALE', genderLabel: 'männlich', promotion: { rank: 'COMMANDER', label: 'Commander' },
    ...overrides,
  },
  nextRank: { label: 'Commander', missingExpertise: 0 },
  skills: [
    { position: 'SECURITY', positionLabel: 'Taktik', rank: 'ADMIRAL', rankLabel: 'Admiral', expertise: 100000, next: null },
    { position: 'NAVIGATION', positionLabel: 'Navigator', rank: 'CADET', rankLabel: 'Kadett', expertise: 40, next: { label: 'Crewmitglied', missingExpertise: 60 } },
  ],
  profile: {
    axes: [
      { position: 'SECURITY', label: 'Taktik', expertise: 100000 },
      { position: 'NAVIGATION', label: 'Navigator', expertise: 40 },
    ],
    rings: [{ label: 'Admiral', expertise: 100000 }],
  },
  log: [{ id: 1, positionLabel: 'Taktik', promotion: null, description: 'Wedge von der Falke hat nun 100000 (+5) Expertise', createdAt: '2026-12-07T10:00:00.000Z' }],
});

const renderDetails = (onChange = vi.fn()) =>
  render(
    <MemoryRouter>
      <CrewmanDetails crewId={5} onChange={onChange} />
    </MemoryRouter>,
  );

it('shows a crew member on a colony with STU labels, skill ranks, profile and log (STU crewmanDetails)', async () => {
  apiMocks.get.mockResolvedValue(details());
  renderDetails();

  expect(await screen.findByRole('heading', { name: 'Wedge' })).toBeTruthy();
  expect(apiMocks.get).toHaveBeenCalledWith('/database/crew/5?count=5');
  expect(screen.getByText('Mensch · männlich')).toBeTruthy();
  expect(screen.getByText('Auf der Kolonie stationiert')).toBeTruthy();
  expect(screen.getAllByText('Taktik').length).toBeGreaterThan(0);
  expect(screen.queryByText('SECURITY')).toBeNull();
  expect(screen.getByText('Maximalrang erreicht')).toBeTruthy();
  expect(screen.getByText('Noch 60 XP bis Crewmitglied')).toBeTruthy();
  expect(screen.getByRole('img', { name: /Fähigkeitsprofil: Taktik 100\.000 XP, Navigator 40 XP/ })).toBeTruthy();
  expect(screen.getByText(/hat nun 100000 \(\+5\) Expertise/)).toBeTruthy();
});

it('renames and promotes by crew id and reports the change', async () => {
  apiMocks.get.mockResolvedValue(details());
  apiMocks.patch.mockResolvedValue(details({ name: 'Wedge Antilles' }));
  apiMocks.post.mockResolvedValue(details({ rankLabel: 'Commander', promotion: null }));
  const changed = vi.fn();
  renderDetails(changed);

  fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Wedge Antilles' } });
  fireEvent.click(screen.getByRole('button', { name: 'Umbenennen' }));
  await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/database/crew/5/name', { name: 'Wedge Antilles' }));
  expect(await screen.findByRole('heading', { name: 'Wedge Antilles' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Zu Commander befördern' }));
  await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/database/crew/5/promote', {}));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Zu Commander befördern' })).toBeNull());
  expect(changed).toHaveBeenCalledTimes(2);
});
