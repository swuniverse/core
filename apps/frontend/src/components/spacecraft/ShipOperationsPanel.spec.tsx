import { MemoryRouter } from 'react-router-dom';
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
  crewRoster: [
    { id: 1, name: 'Leia', position: 'COMMAND', rank: 'CAPTAIN', rankLabel: 'Captain', guest: false },
    { id: 9, name: 'Lando', position: 'CREWMAN', rank: 'CADET', rankLabel: 'Kadett', guest: true },
  ],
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

    fireEvent.click(await screen.findByRole('button', { name: 'Crewposten verwalten' }));
    expect(await screen.findByText(/Oberleutnant/)).toBeTruthy();
    expect(screen.getByText('Mensch')).toBeTruthy();
    expect(screen.getByAltText('Mensch Leia').getAttribute('src')).toBe('/api/crew-species/11/graphics/w1?v=2');
    expect(screen.getByText(/10.000 Expertise/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leia zum Commander befördern' })).toBeTruthy();
    // Select, then pick a position with a free seat (keyboard/touch path).
    fireEvent.click(screen.getByRole('button', { name: 'Leia auswählen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leia als 1. Offizier einsetzen' }));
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
    // STU RenameCrewman goes by crew id; the ship roster reloads afterwards.
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/database/crew/1/name',
        { name: 'General Leia' },
      ),
    );
    await waitFor(() => expect(apiMocks.get).toHaveBeenLastCalledWith('/spacecraft/2/crew'));
  });

  it('shows skills, the next rank and the experience log of a crew member', async () => {
    const leia = {
      id: 1, name: 'Leia', type: 'CAPTAIN', gender: 'FEMALE', position: 'CAPTAIN',
      rank: 'CADET', rankLabel: 'Kadett', speciesLabel: 'Mensch', portraitUrl: null,
      expertise: [{ position: 'CAPTAIN', amount: 40 }], promotion: null,
    };
    const crew = { positions: [{ slot: 'CAPTAIN', target: 1, crew: [leia] }], unassignedCrew: [] };
    const crewman = (count: number) => ({
      member: {
        id: 1, name: 'Leia', rank: 'CADET', rankLabel: 'Kadett', speciesLabel: 'Mensch', portraitUrl: null, rankExpertise: 0,
        highestExpertise: 40, skills: [], position: 'CAPTAIN', positionLabel: 'Kommandierender Offizier',
        location: { type: 'SHIP', id: 2, name: 'Falke', own: true, shipClassId: null, shipClassKey: null, sector: null },
        inEscapePod: false, onForeignStation: false, onForeignStationInactive: false,
        gender: 'FEMALE', genderLabel: 'weiblich', promotion: null,
      },
      nextRank: { label: 'Crewmitglied', missingExpertise: 60 },
      skills: [{ position: 'CAPTAIN', positionLabel: 'Kommandierender Offizier', rankLabel: 'Kadett', expertise: 40, next: { label: 'Crewmitglied', missingExpertise: 60 } }],
      profile: { axes: [{ position: 'CAPTAIN', label: 'Kommandierender Offizier', expertise: 40 }], rings: [{ label: 'Admiral', expertise: 100000 }] },
      log: Array.from({ length: count === 5 ? 1 : 0 }, () => ({
        id: 7,
        positionLabel: 'Kommandierender Offizier',
        promotion: 'Beförderung Kadett -> Crewmitglied',
        description: 'Leia von der Falke hat nun 40 (+5) Expertise für das Ausrufen der Alarmstufe Gelb oder Rot',
        createdAt: '2026-12-07T10:00:00.000Z',
      })),
    });
    apiMocks.get.mockImplementation((path: string) => {
      const match = /^\/database\/crew\/1\?count=(\d+)$/.exec(path);
      if (match) return Promise.resolve(crewman(Number(match[1])));
      return Promise.resolve(path.endsWith('/crew') ? crew : details);
    });
    render(
      <MemoryRouter>
        <ShipOperationsPanel shipId={2} showDetails onCloseDetails={vi.fn()} showEnergy={false} onCloseEnergy={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Crewposten verwalten' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Details zu Leia' }));

    expect(await screen.findByText(/Noch 60 Expertise bis Crewmitglied/)).toBeTruthy();
    expect(screen.getByText('Noch 60 XP bis Crewmitglied')).toBeTruthy();
    expect(screen.getByText('Beförderung Kadett -> Crewmitglied')).toBeTruthy();
    expect(screen.getByText(/hat nun 40 \(\+5\) Expertise/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Anzahl Einträge'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aktualisieren' }));
    expect(await screen.findByText('Keine Einträge vorhanden')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/database/crew/1?count=3');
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
      await screen.findByRole('dialog', { name: 'Energieverbrauch' }),
    ).toBeTruthy();
    expect(screen.getByText('Lebenserhaltung')).toBeTruthy();
    expect(screen.getByText('1 Energie')).toBeTruthy();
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
    expect(await screen.findByText('4 / 2')).toBeTruthy();
    expect(screen.getByText('Minimal-Crew')).toBeTruthy();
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
  fireEvent.click(await screen.findByRole('button', { name: 'Crewposten verwalten' }));
  expect(await screen.findByText('Gast')).toBeTruthy();
  expect(screen.queryByLabelText('Name von Gast')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Gast in Rettungskapsel ablegen' }));
  await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/crew/4/release', {}));
});

describe('Crewposten verwalten (STU drag and drop)', () => {
  const member = (id: number, name: string, position: string) => ({
    id, name, type: 'CREWMAN', gender: 'MALE', position, rank: 'CADET',
    rankLabel: 'Kadett', speciesLabel: 'Mensch', portraitUrl: null, expertise: [], promotion: null,
  });
  const crew = {
    positions: [
      { slot: 'CAPTAIN', target: 1, crew: [member(1, 'Han', 'CAPTAIN')] },
      { slot: 'TECHNICAL', target: 2, crew: [] },
      { slot: 'CREWMAN', target: null, crew: [member(2, 'Biggs', 'CREWMAN')] },
    ],
    unassignedCrew: [],
  };
  const open = async () => {
    apiMocks.get.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.get.mockImplementation((path: string) => Promise.resolve(path.endsWith('/crew') ? crew : details));
    apiMocks.patch.mockResolvedValue(crew);
    render(<ShipOperationsPanel shipId={2} showDetails onCloseDetails={vi.fn()} showEnergy={false} onCloseEnergy={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Crewposten verwalten' }));
    await screen.findByRole('dialog', { name: 'Crewposten verwalten' });
  };
  const dataTransfer = (id: number) => ({ getData: () => String(id), setData: vi.fn(), effectAllowed: '' });

  it('shows German position names, seat counts and free seats', async () => {
    await open();
    expect(screen.getByText('Kommandierender Offizier · 1 / 1')).toBeTruthy();
    expect(screen.getByText('Ingenieur · 0 / 2')).toBeTruthy();
    expect(screen.getByText('Crewman · 1 zugewiesen')).toBeTruthy();
    expect(screen.getAllByText('Freier Posten')).toHaveLength(2);
  });

  it('moves a dropped crew member into a free seat and swaps on a card', async () => {
    await open();
    fireEvent.drop(screen.getByRole('region', { name: 'Ingenieur' }), { dataTransfer: dataTransfer(2) });
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/crew/2/slot', { slot: 'TECHNICAL' }));
    fireEvent.drop(screen.getByText('Han').closest('[draggable]')!, { dataTransfer: dataTransfer(2) });
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/crew/2/slot', { slot: 'CAPTAIN', swapCrewId: 1 }),
    );
  });

  it('ignores drops on a full position and offers a swap instead', async () => {
    await open();
    fireEvent.drop(screen.getByRole('region', { name: 'Kommandierender Offizier' }), { dataTransfer: dataTransfer(2) });
    fireEvent.click(screen.getByRole('button', { name: 'Biggs auswählen' }));
    expect(screen.queryByRole('button', { name: 'Biggs als Kommandierender Offizier einsetzen' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Biggs mit Han tauschen' }));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/crew/2/slot', { slot: 'CAPTAIN', swapCrewId: 1 }),
    );
    expect(apiMocks.patch).toHaveBeenCalledTimes(1);
  });

  it('lists guest crew separately in the ship information', async () => {
    await open();
    expect(screen.getByRole('heading', { name: 'Gast-Crew' })).toBeTruthy();
    expect(screen.getByText('1. Offizier · Captain')).toBeTruthy();
  });
});
