import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ShipOperationsPanel } from './ShipOperationsPanel';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const details = {
  id: 2,
  name: 'Falke',
  shipClassId: 1,
  status: 'IDLE',
  alertState: 'GREEN',
  operatingMode: 'NORMAL',
  hull: 10,
  hullMax: 20,
  shields: 5,
  shieldsMax: 10,
  energy: 8,
  energyMax: 12,
  epsMax: 12,
  reactorOutput: 4,
  warpdrive: 1,
  warpdriveMax: 3,
  warpSpeed: 1,
  battery: 2,
  batteryMax: 4,
  evadeChance: 0,
  crew: 1,
  crewMax: 2,
  reactorWarpSplit: 100,
  runtimeSystems: {
    LIFE_SUPPORT: { active: true, cooldown: 0, integrity: 100 },
  },
  posX: 1,
  posY: 1,
  crewRoster: [{ id: 1, name: 'Leia', position: 'COMMAND', rank: 'CAPTAIN' }],
};

describe('ShipOperationsPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
  });

  it('loads authoritative details and energy flow in accessible dialogs', async () => {
    apiMocks.get.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('details')
          ? details
          : {
              energy: { current: 8, max: 12 },
              warpdrive: { current: 1, max: 3 },
              battery: { current: 2, max: 4 },
              reactorOutput: 4,
              reactorWarpSplit: 100,
              flightCost: 1,
              epsProduction: 4,
              warpProduction: 0,
              totalSystemConsumption: 1,
              netEps: 3,
              systems: [
                {
                  systemKey: 'LIFE_SUPPORT',
                  label: 'Lebenserhaltung',
                  active: true,
                  epsPerTick: 1,
                },
              ],
            },
      ),
    );
    render(
      <ShipOperationsPanel
        shipId={2}
        showDetails
        onCloseDetails={vi.fn()}
        showEnergy={false}
        onCloseEnergy={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole('dialog', { name: 'Schiffsinformationen' }),
    ).toBeTruthy();
    expect(screen.getByText('Leia')).toBeTruthy();
    expect(screen.getByText(/Lebenserhaltung: 100%/)).toBeTruthy();
    expect(screen.queryByText(/aktiv$/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dialog schließen' }));
  });

  it('assigns positions and renames crew members from the crew window', async () => {
    const crew = {
      positions: [
        {
          slot: 'CAPTAIN',
          target: 1,
          crew: [
            {
              id: 1,
              name: 'Leia',
              type: 'CAPTAIN',
              gender: 'FEMALE',
              originColony: { id: 8, name: 'Alderaan' },
              position: 'CAPTAIN',
              rank: 'LIEUTENANT_COMMANDER',
              rankLabel: 'Oberleutnant',
              speciesLabel: 'Mensch',
              portraitUrl: '/api/crew-species/11/graphics/w1?v=2',
              expertise: [{ position: 'CAPTAIN', amount: 10000 }],
              promotion: { rank: 'COMMANDER', label: 'Commander' },
            },
          ],
        },
        { slot: 'COMMAND', target: 1, crew: [] },
      ],
      unassignedCrew: [],
    };
    apiMocks.get.mockImplementation((path: string) =>
      Promise.resolve(path.endsWith('/crew') ? crew : details),
    );
    apiMocks.patch.mockResolvedValue(crew);
    render(
      <ShipOperationsPanel
        shipId={2}
        showDetails
        onCloseDetails={vi.fn()}
        showEnergy={false}
        onCloseEnergy={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Crew verwalten' }));
    expect(await screen.findByText(/Alderaan/)).toBeTruthy();
    expect(screen.getByText(/Oberleutnant/)).toBeTruthy();
    expect(screen.getByText(/Mensch · FEMALE/)).toBeTruthy();
    expect(screen.getByAltText('Mensch Leia').getAttribute('src')).toBe('/api/crew-species/11/graphics/w1?v=2');
    expect(screen.getByText(/10.000 Expertise/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leia zum Commander befördern' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Position für Leia'), {
      target: { value: 'COMMAND' },
    });
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/crew/1/slot',
        { slot: 'COMMAND' },
      ),
    );

    fireEvent.change(screen.getByLabelText('Name von Leia'), {
      target: { value: 'General Leia' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Leia umbenennen' }));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/crew/1/name',
        { name: 'General Leia' },
      ),
    );
  });

  it('shows skills, the next rank and the experience log of a crew member', async () => {
    const leia = {
      id: 1, name: 'Leia', type: 'CAPTAIN', gender: 'FEMALE', originColony: null, position: 'CAPTAIN',
      rank: 'CADET', rankLabel: 'Kadett', speciesLabel: 'Mensch', portraitUrl: null,
      expertise: [{ position: 'CAPTAIN', amount: 40 }], promotion: null,
    };
    const crew = { positions: [{ slot: 'CAPTAIN', target: 1, crew: [leia] }], unassignedCrew: [] };
    const crewman = (count: number) => ({
      member: leia,
      shipName: 'Falke',
      nextRank: { label: 'Crewmitglied', missingExpertise: 60 },
      skills: [{ position: 'CAPTAIN', rankLabel: 'Kadett', expertise: 40, next: { label: 'Crewmitglied', missingExpertise: 60 } }],
      log: Array.from({ length: count === 5 ? 1 : 0 }, () => ({
        id: 7,
        position: 'CAPTAIN',
        promotion: 'Beförderung Kadett -> Crewmitglied',
        description: 'Leia von der Falke hat nun 40 (+5) Expertise für das Ausrufen der Alarmstufe Gelb oder Rot',
        createdAt: '2026-12-07T10:00:00.000Z',
      })),
    });
    apiMocks.get.mockImplementation((path: string) => {
      const match = /\/crew\/1\/details\?count=(\d+)$/.exec(path);
      if (match) return Promise.resolve(crewman(Number(match[1])));
      return Promise.resolve(path.endsWith('/crew') ? crew : details);
    });
    render(
      <ShipOperationsPanel shipId={2} showDetails onCloseDetails={vi.fn()} showEnergy={false} onCloseEnergy={vi.fn()} />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Crew verwalten' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Details zu Leia' }));

    expect(await screen.findByText(/Noch 60 Expertise bis Crewmitglied/)).toBeTruthy();
    expect(screen.getByText('Noch 60 XP bis Crewmitglied')).toBeTruthy();
    expect(screen.getByText('Beförderung Kadett -> Crewmitglied')).toBeTruthy();
    expect(screen.getByText(/hat nun 40 \(\+5\) Expertise/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Anzahl Einträge'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aktualisieren' }));
    expect(await screen.findByText('Keine Einträge vorhanden')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/crew/1/details?count=3');
  });

  it('shows EPS consumption in a modal when requested', async () => {
    apiMocks.get.mockResolvedValue({
      energy: { current: 8, max: 12 },
      reactorOutput: 4,
      epsProduction: 4,
      totalSystemConsumption: 1,
      netEps: 3,
      systems: [
        { systemKey: 'LIFE_SUPPORT', label: 'Lebenserhaltung', epsPerTick: 1 },
      ],
    });
    render(
      <ShipOperationsPanel
        shipId={2}
        showDetails={false}
        onCloseDetails={vi.fn()}
        showEnergy
        onCloseEnergy={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole('dialog', { name: 'EPS Verbrauch' }),
    ).toBeTruthy();
    expect(screen.getByText('Lebenserhaltung')).toBeTruthy();
    expect(screen.getByText('1 EPS')).toBeTruthy();
  });

  it('shows the crew count when no individual roster is present', async () => {
    apiMocks.get.mockResolvedValue({ ...details, crew: 4, crewRoster: [] });
    render(
      <ShipOperationsPanel
        shipId={2}
        showDetails
        onCloseDetails={vi.fn()}
        showEnergy={false}
        onCloseEnergy={vi.fn()}
      />,
    );
    expect(await screen.findByText('4 (0,2)')).toBeTruthy();
  });

  it('renders no inline alarm controls', async () => {
    render(
      <ShipOperationsPanel
        shipId={2}
        showDetails={false}
        onCloseDetails={vi.fn()}
        showEnergy={false}
        onCloseEnergy={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Gelb' })).toBeNull();
  });
});


it('shows foreign crew with a release action and no personal editing controls', async () => {
  const crew = { positions: [], unassignedCrew: [], foreignCrew: [{ id: 4, name: 'Gast', ownerId: 8 }] };
  apiMocks.get.mockImplementation((path: string) => Promise.resolve(path.endsWith('/crew') ? crew : details));
  apiMocks.post.mockResolvedValue({});
  render(<ShipOperationsPanel shipId={2} showDetails onCloseDetails={vi.fn()} showEnergy={false} onCloseEnergy={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Crew verwalten' }));
  expect(await screen.findByText('Gast')).toBeTruthy();
  expect(screen.queryByLabelText('Name von Gast')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Gast in Rettungskapsel ablegen' }));
  await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/crew/4/release', {}));
});
