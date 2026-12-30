import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { useAuthStore } from '../stores/auth.store';
import { formatDateTime } from '../lib/format';
import { DatabasePage, DatabaseSystemDetailPage } from './database';
vi.mock('../components/database/DatabaseProgress', () => ({ DatabaseProgress: () => null }));

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: apiMocks,
}));

describe('DatabasePage', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/overview') {
        return Promise.resolve({
          settlers: 1,
          colonies: 0,
          ships: 0,
          totalTechs: 0,
          sections: [],
        });
      }
      if (url.startsWith('/database/settlers')) {
        return Promise.resolve({
          entries: [
            {
              id: 1,
              username: 'vader',
              displayName: 'Vader',
              avatar: null,
              faction: 'GALACTIC_EMPIRE',
              factionName: 'Imperium',
              alliance: { id: 7, name: 'Sith-Orden', color: null },
            },
            {
              id: 2,
              username: 'lone',
              displayName: null,
              avatar: null,
              faction: null,
              factionName: 'Unbekannt',
              alliance: null,
            },
          ],
          page: 2,
          pageCount: 3,
          total: 60,
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
  });

  it.each(['system-types', 'planet-types', 'regions', 'trade-posts'])('uses only backend layer choices and sends the selected filter: %s', async (view) => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === `/database/${view}` || url === `/database/${view}?layerId=8`) {
        return Promise.resolve({
          layers: [{ id: 7, name: 'Known core' }, { id: 8, name: 'Known rim' }],
          discovered: 0, total: 0, entries: [],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(<MemoryRouter initialEntries={[`/database?view=${view}`]}><DatabasePage /></MemoryRouter>);
    const select = await screen.findByRole('combobox', { name: 'Kartenebene' });
    expect(select.closest('label')?.classList.contains('text-xs')).toBe(true);
    expect(Array.from(select.querySelectorAll('option')).map((option) => option.textContent)).toEqual(['Alle bekannten Ebenen', 'Known core', 'Known rim']);
    fireEvent.change(select, { target: { value: '8' } });
    await waitFor(() => expect(apiMocks.get).toHaveBeenCalledWith(`/database/${view}?layerId=8`));
  });

  it('opens the region catalog from the hub and masks undiscovered regions', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/regions') {
        return Promise.resolve({
          layers: [{ id: 1, name: 'Äußerer Rand' }],
          discovered: 1,
          total: 2,
          entries: [
            {
              regionId: 3,
              discovered: true,
              name: 'Hutt-Raum',
              description: 'Schmuggler und Kartelle',
              layerId: 1,
              layerName: 'Äußerer Rand',
              discoveredAt: '2026-11-15T10:00:00.000Z',
            },
            { regionId: 4, discovered: false, name: null, description: null, layerId: null, layerName: null, discoveredAt: null },
          ],
        });
      }
      return Promise.resolve({ settlers: 0, colonies: 0, ships: 0, totalTechs: 0, sections: [] });
    });
    render(<MemoryRouter initialEntries={['/database']}><DatabasePage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: 'Regionen' }));

    expect(await screen.findByText('Katalogfortschritt: 1 / 2')).toBeTruthy();
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('Hutt-Raum')).toBeTruthy();
    expect(within(rows[0]).getByText('Schmuggler und Kartelle')).toBeTruthy();
    expect(within(rows[0]).getByText('Äußerer Rand')).toBeTruthy();
    expect(within(rows[1]).getAllByText('???')).toHaveLength(3);
    expect(screen.queryByText('Kartierung wird aufgebaut')).toBeNull();
  });

  it('offers crew moderation only to admins and moderators', async () => {
    apiMocks.get.mockResolvedValue({ settlers: 0, colonies: 0, ships: 0, totalTechs: 0, sections: [] });
    useAuthStore.setState({ user: { isAdmin: false, permissions: [] } as never });
    const { unmount } = render(<MemoryRouter initialEntries={['/database']}><DatabasePage /></MemoryRouter>);
    await screen.findByRole('button', { name: 'Regionen' });
    expect(screen.queryByRole('button', { name: 'Crew-Moderation' })).toBeNull();
    unmount();

    useAuthStore.setState({ user: { isAdmin: false, permissions: ['CREW_SPECIES_MODERATION'] } as never });
    render(<MemoryRouter initialEntries={['/database']}><DatabasePage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Crew-Moderation' })).toBeTruthy();
  });

  it('opens the employer ranking from the colony group and shows the own score and position', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/rankings/satisfied-workers') {
        return Promise.resolve({
          title: 'Die Top 10 der besten Arbeitgeber',
          metricLabel: 'Zufriedene Arbeiter',
          entries: [{ userId: 1, username: 'Leia', score: 120, rank: 1 }],
          currentUser: { userId: 2, username: 'Han', score: 45, rank: 11 },
        });
      }
      return Promise.resolve({ sections: [] });
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );
    const colonies = screen.getByRole('heading', { name: 'Kolonien' })
      .parentElement as HTMLElement;
    fireEvent.click(
      within(colonies).getByRole('button', {
        name: 'Die Top 10 der besten Arbeitgeber',
      }),
    );
    const table = await screen.findByRole('table');
    expect(
      screen.getByRole('heading', {
        name: 'Die Top 10 der besten Arbeitgeber',
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('columnheader', { name: 'Zufriedene Arbeiter' }),
    ).toBeTruthy();
    expect(within(table).getByText('Leia')).toBeTruthy();
    expect(within(table).getByText('120')).toBeTruthy();
    expect(screen.getByText('Dein Punktestand: 45 (Platz 11)')).toBeTruthy();
  });

  it('offers a quick PM on player rankings except for the own account', async () => {
    useAuthStore.setState({ user: { id: 2 } as never });
    apiMocks.get.mockImplementation((url: string) =>
      url === '/database/rankings/research'
        ? Promise.resolve({
            title: 'Die 10 besten Forscher',
            metricLabel: 'Ansehen',
            entries: [
              { userId: 1, username: 'Leia', score: 120, rank: 1 },
              { userId: 2, username: 'Han', score: 45, rank: 2 },
            ],
            currentUser: { userId: 2, username: 'Han', score: 45, rank: 2 },
          })
        : Promise.resolve({ sections: [] }),
    );
    render(
      <MemoryRouter initialEntries={['/database?view=rankings&ranking=research']}>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Nachricht an Leia schreiben' }));
    expect(screen.getByText(/Empfänger:/).textContent).toContain('(1)');
    expect(screen.queryByRole('button', { name: 'Nachricht an Han schreiben' })).toBeNull();
    useAuthStore.setState({ user: null });
  });

  it('shows avatars, the explanation and the discovery date tooltip on player rankings', async () => {
    apiMocks.get.mockImplementation((url: string) =>
      url === '/database/rankings/discoveries'
        ? Promise.resolve({
            title: 'Die 10 besten Entdecker',
            metricLabel: 'Entdeckungen',
            description: ['In dieser Liste werden die 10 Spieler mit den meisten Entdeckungen im Spiel aufgeführt.'],
            entries: [
              {
                userId: 1,
                username: 'Leia',
                avatar: '/avatars/leia.png',
                faction: 'REBELLION',
                score: 7,
                scoredAt: '2026-11-05T10:00:00.000Z',
                rank: 1,
              },
            ],
            currentUser: null,
          })
        : Promise.resolve({ sections: [] }),
    );
    const { container } = render(
      <MemoryRouter initialEntries={['/database?view=rankings&ranking=discoveries']}>
        <DatabasePage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole('table');
    expect(container.querySelector('img[src="/avatars/leia.png"]')).toBeTruthy();
    expect(
      screen.getByText('In dieser Liste werden die 10 Spieler mit den meisten Entdeckungen im Spiel aufgeführt.'),
    ).toBeTruthy();
    expect(within(table).getByText('7').getAttribute('title')).toBe(
      formatDateTime('2026-11-05T10:00:00.000Z'),
    );
    expect(screen.getByText('Dein Punktestand: 0')).toBeTruthy();
  });

  it('groups all available highscores and opens the RPG and Aurodium rankings', async () => {
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    for (const heading of ['Siedler', 'Schiffe (anonym)', 'Handel', 'Kolonien']) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Die 10 bestbewerteten RPG-Schreiber' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Die 10 Günstlinge der Hutten' })).toBeTruthy();
  });

  it('renders separate NPC and administrator sections with profile and PM links', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/npcs') {
        return Promise.resolve({
          npcs: [
            {
              id: 9,
              username: 'Hutten-Kartell',
              displayName: 'Hutten-Kartell',
              avatar: null,
              faction: null,
              factionName: null,
            },
          ],
          administrators: [
            {
              id: 2,
              username: 'admin',
              displayName: 'Leitstelle',
              avatar: null,
              faction: 'EMPIRE',
              factionName: 'Galaktisches Imperium',
            },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'NPCs & Administratoren' }));

    expect(await screen.findByRole('heading', { name: 'NPCs' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Administratoren' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hutten-Kartell' }).getAttribute('href')).toBe(
      '/players/9',
    );
    expect(screen.getByRole('link', { name: 'Leitstelle' }).getAttribute('href')).toBe(
      '/players/2',
    );
    expect(screen.getByLabelText('Nachricht an Hutten-Kartell schreiben')).toBeTruthy();
    expect(screen.getByLabelText('Nachricht an Leitstelle schreiben')).toBeTruthy();
  });

  it('opens station hulls from the Ships & Stations group and masks discoveries', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/station-classes') {
        return Promise.resolve({
          discovered: 1,
          total: 2,
          entries: [
            {
              key: 'REBEL_SHIPYARD',
              discovered: true,
              name: 'Raumwerft',
              discoveredAt: '2026-10-28T12:00:00.000Z',
            },
            {
              key: 'EMPIRE_BASE',
              discovered: false,
              name: null,
              discoveredAt: null,
            },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Schiffe & Stationen' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stationsrümpfe' }));

    expect(await screen.findByRole('heading', { name: 'Stationsrümpfe' })).toBeTruthy();
    expect(screen.getByText('Raumwerft')).toBeTruthy();
    expect(screen.getByText('???')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/database/station-classes');
  });

  it('links the trade-post hub entry and shows only discovered posts (tmw-AUD-13)', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/trade-posts') {
        return Promise.resolve({
          layers: [{ id: 2, name: 'Äußerer Rand' }],
          discovered: 1,
          total: 2,
          entries: [
            {
              id: 1,
              discovered: true,
              name: 'Hutten-Handelsposten',
              location: { layerId: 2, layerName: 'Äußerer Rand', x: 7, y: 8, systemName: 'Nal Hutta' },
              discoveredAt: '2026-11-20T10:00:00.000Z',
            },
            { id: 2, discovered: false, name: null, location: null, discoveredAt: null },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Handelsstationen' }));

    expect(await screen.findByText('Hutten-Handelsposten')).toBeTruthy();
    expect(screen.getByText('Katalogfortschritt: 1 / 2')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Nal Hutta · Äußerer Rand 7:8' }).getAttribute('href'),
    ).toBe('/starmap?layer=2&x=7&y=8');
    expect(screen.getByText(new Date('2026-11-20T10:00:00.000Z').toLocaleString('de-DE'))).toBeTruthy();
    const hidden = screen.getByText('???').closest('tr');
    expect(Array.from(hidden?.querySelectorAll('td') ?? []).map((cell) => cell.textContent)).toEqual(['???', '---', '---']);
  });

  it('opens RPG ships from the Ships & Stations group and masks undiscovered entries (tmw-AUD-06c)', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/rpg-ships') {
        return Promise.resolve({
          discovered: 1,
          total: 2,
          entries: [
            { id: 3, discovered: true, name: 'Executor', description: 'Flaggschiff', discoveredAt: '2026-12-01T10:00:00.000Z' },
            { id: 1, discovered: false, name: null, description: null, discoveredAt: null },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'RPG-Schiffe' }));

    expect(await screen.findByText('Executor')).toBeTruthy();
    expect(screen.getByText('Flaggschiff')).toBeTruthy();
    expect(screen.getByText('Katalogfortschritt: 1 / 2')).toBeTruthy();
    expect(screen.getByText(new Date('2026-12-01T10:00:00.000Z').toLocaleString('de-DE'))).toBeTruthy();
    const hidden = screen.getByText('???').closest('tr');
    expect(Array.from(hidden?.querySelectorAll('td') ?? []).map((cell) => cell.textContent)).toEqual(['???', '---', '---']);
  });

  it('opens the commodity overview and shows linked storage locations', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/commodities/overview') {
        return Promise.resolve([
          { commodityId: 2, commodityName: 'Doonium', total: 1234 },
        ]);
      }
      if (url === '/database/commodities/2/locations') {
        return Promise.resolve({
          commodityId: 2,
          commodityName: 'Doonium',
          total: 1234,
          locations: [
            {
              type: 'COLONY',
              id: 7,
              name: 'Alderaan',
              location: 'Core',
              amount: 1200,
            },
            {
              type: 'SPACECRAFT',
              id: 9,
              name: '[color=#ff0000]Falcon[/color]',
              location: 'Core',
              amount: 34,
            },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Warenübersicht' }));
    expect(await screen.findByText('1.234')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Doonium/ }));

    expect(
      (await screen.findByRole('link', { name: 'Alderaan' })).getAttribute('href'),
    ).toBe('/colonies?colony=7');
    expect(
      screen.getByRole('link', { name: 'Falcon' }).getAttribute('href'),
    ).toBe('/spacecraft/9');
    expect(screen.queryByText(/\[color/)).toBeNull();
  });

  it('opens the most active trade posts from the Handel group as a post table', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/rankings/trade-posts') {
        return Promise.resolve({
          title: 'Die 10 aktivsten Handelsposten',
          metricLabel: 'Transaktionen (7 Tage)',
          kind: 'trade-posts',
          entries: [
            { rank: 1, tradePostId: 4, postName: 'Mos Eisley', networkName: 'Hutten-Handelsnetz', score: 1234 },
          ],
          currentUser: null,
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    const handel = screen.getByRole('heading', { name: 'Handel' }).parentElement as HTMLElement;
    fireEvent.click(within(handel).getByRole('button', { name: 'Die 10 aktivsten Handelsposten' }));

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      '#', 'Handelsposten', 'Handelsnetz', 'Transaktionen (7 Tage)',
    ]);
    expect(within(table).getByText('Mos Eisley')).toBeTruthy();
    expect(within(table).getByText('Hutten-Handelsnetz')).toBeTruthy();
    expect(within(table).getByText('1234')).toBeTruthy();
    expect(screen.queryByText(/Dein Punktestand/)).toBeNull();
  });

  it('renders the anonymous flight ranking without player names', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/rankings/flights') {
        return Promise.resolve({
          title: 'Die Top 10 der Vielflieger',
          metricLabel: 'Geflogene Felder',
          anonymous: true,
          entries: [
            { rank: 1, faction: 'REBELLION', score: 42, shipCount: 3 },
          ],
          currentUser: { rank: 12, score: 5, shipCount: 1 },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Die Top 10 der Vielflieger' }),
    );

    expect(await screen.findByText('REBELLION')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.queryByText('Commander')).toBeNull();
    expect(screen.queryByText('Leia')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Nachricht an/ })).toBeNull();
    expect(screen.getByText('Dein Punktestand: 5 (Platz 12)')).toBeTruthy();
  });

  it('links settlers to their profile and alliance pages and shows id and faction', async () => {
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Siedlerliste' }),
    );

    const link = await screen.findByRole('link', { name: 'Vader' });
    expect(link.getAttribute('href')).toBe('/players/1');
    const row = link.closest('tr') as HTMLElement;
    expect(within(row).getByText('Imperium')).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Sith-Orden' }).getAttribute('href')).toBe('/alliances/7');
    expect(within(row).getByText('1')).toBeTruthy();
    // Settler without alliance; the old SWU columns are gone.
    expect(screen.queryByText('Ansehen')).toBeNull();
    expect(screen.queryByText('Kolonien')).toBeNull();
  });

  describe('settler list controls', () => {
    const renderList = (search = '?view=settlers') =>
      render(
        <MemoryRouter initialEntries={[`/database${search}`]}>
          <DatabasePage />
        </MemoryRouter>,
      );
    const lastSettlerUrl = () =>
      apiMocks.get.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith('/database/settlers')).at(-1);

    it('reads page, sort, order and search from the URL', async () => {
      renderList('?view=settlers&page=2&sort=faction&order=desc&search=Leia');
      await screen.findByRole('link', { name: 'Vader' });

      expect(lastSettlerUrl()).toBe('/database/settlers?page=2&sort=faction&order=desc&search=Leia');
      expect((screen.getByLabelText('Siedler suchen') as HTMLInputElement).value).toBe('Leia');
      expect(screen.getByRole('columnheader', { name: /Fraktion/ }).getAttribute('aria-sort')).toBe('descending');
    });

    it('searches by name or id and starts at the first page', async () => {
      renderList('?view=settlers&page=3');
      fireEvent.change(await screen.findByLabelText('Siedler suchen'), { target: { value: ' Vader ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Suchen' }));

      await waitFor(() => expect(lastSettlerUrl()).toBe('/database/settlers?search=Vader'));
    });

    it('changes the sort field and flips the direction on a second click', async () => {
      renderList();
      await screen.findByRole('link', { name: 'Vader' });

      fireEvent.click(screen.getByRole('button', { name: 'Allianz' }));
      await waitFor(() => expect(lastSettlerUrl()).toBe('/database/settlers?sort=alliance&order=asc'));
      fireEvent.click(await screen.findByRole('button', { name: /Allianz/ }));
      await waitFor(() => expect(lastSettlerUrl()).toBe('/database/settlers?sort=alliance&order=desc'));
    });

    it('keeps the table mounted while the next page loads and ignores an outdated answer', async () => {
      const entry = (username: string) => ({
        id: 1, username, displayName: null, avatar: null, faction: null, factionName: 'Unbekannt', alliance: null,
      });
      const answers: Record<string, (value: unknown) => void> = {};
      const base = apiMocks.get.getMockImplementation() as (url: string) => Promise<unknown>;
      apiMocks.get.mockImplementation((url: string) =>
        url.startsWith('/database/settlers?page=')
          ? new Promise((resolve) => { answers[url] = resolve; })
          : base(url),
      );
      renderList();
      await screen.findByRole('link', { name: 'Vader' });
      const input = screen.getByLabelText('Siedler suchen');

      fireEvent.click(screen.getByRole('button', { name: 'Seite 3' }));
      await waitFor(() => expect(answers['/database/settlers?page=3']).toBeDefined());
      expect(screen.getByLabelText('Siedler suchen')).toBe(input);
      expect(screen.getByRole('link', { name: 'Vader' })).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Seite 2' }));
      await waitFor(() => expect(answers['/database/settlers?page=2']).toBeDefined());
      answers['/database/settlers?page=2']({ entries: [entry('zwei')], page: 2, pageCount: 3, total: 60 });
      await screen.findByRole('link', { name: 'zwei' });
      answers['/database/settlers?page=3']({ entries: [entry('drei')], page: 3, pageCount: 3, total: 60 });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(screen.queryByRole('link', { name: 'drei' })).toBeNull();
    });

    it('turns the page through the page numbers', async () => {
      renderList('?view=settlers&sort=faction');
      await screen.findByRole('link', { name: 'Vader' });

      fireEvent.click(screen.getByRole('button', { name: 'Seite 3' }));

      await waitFor(() => expect(lastSettlerUrl()).toBe('/database/settlers?page=3&sort=faction'));
    });
  });

  it('offers a quick PM in the settler list except for the own account', async () => {
    useAuthStore.setState({ user: { id: 1 } as never });
    const { rerender } = render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Siedlerliste' }));
    await screen.findByRole('link', { name: 'Vader' });
    expect(screen.queryByRole('button', { name: 'Nachricht an Vader schreiben' })).toBeNull();

    useAuthStore.setState({ user: { id: 2 } as never });
    rerender(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Nachricht an Vader schreiben' }));
    expect(screen.getByText(/Empfänger:/).textContent).toContain('(1)');
    useAuthStore.setState({ user: null });
  });

  it('renders an unlocked system as a complete static coordinate raster', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/systems/20') {
        return Promise.resolve({
          availability: 'AVAILABLE',
          id: 20,
          name: 'Bespin',
          layerId: 7,
          cx: 1,
          cy: 3,
          systemTypeId: 1049,
          systemTypeName: 'Gelber Zwerg',
          maxX: 3,
          maxY: 2,
          fields: [
            {
              id: 101,
              sx: 1,
              sy: 2,
              fieldType: { id: 5, key: 'EMPTY_SPACE', name: 'Leerer Raum' },
              celestialObject: {
                id: 90,
                objectType: 1,
                name: 'Bespin II',
                description: 'Gasriese',
                posX: 1,
                posY: 2,
                classId: 42,
                isColonizable: true,
              },
            },
            {
              id: 102,
              sx: 3,
              sy: 1,
              fieldType: {
                id: 6,
                key: 'ASTEROID_CLUSTER',
                name: 'Asteroidenfeld',
              },
              celestialObject: {
                id: 91,
                objectType: 3,
                name: 'Asteroidengürtel',
                description: null,
                posX: 3,
                posY: 1,
                classId: 999,
                isColonizable: false,
              },
            },
          ],
          colonies: [
            {
              id: 12,
              name: 'Cloud City',
              owner: { id: 77, username: 'lando' },
              isOwn: false,
              isAbandoned: false,
              posX: 3,
              posY: 4,
              celestialObjectId: null,
              canMessageOwner: true,
            },
          ],
          scans: [
            {
              id: 501,
              colonyId: 12,
              scanner: { id: 42, username: 'han' },
              provenance: 'OWN',
              canDelete: true,
              systemId: 20,
              snapshot: {
                colonyName: 'Alte Wolkenstadt',
                owner: { id: 55, username: 'calrissian' },
                scannedAt: '2026-10-01T12:00:00.000Z',
                system: { id: 20, celestialObjectId: null },
                colonyClassId: 1,
                surface: {
                  width: 2,
                  height: 2,
                  deposits: [],
                  fields: [
                    {
                      fieldIndex: 0,
                      fieldType: 101,
                      terrainTileId: null,
                      buildingId: null,
                      buildingName: null,
                      hasBuilding: false,
                      isConstruction: false,
                      isActive: false,
                      integrityPercent: null,
                    },
                  ],
                },
              },
              current: {
                colony: {
                  id: 12,
                  name: 'Cloud City',
                  owner: { id: 77, username: 'lando' },
                  isAbandoned: false,
                  posX: 3,
                  posY: 4,
                  celestialObjectId: null,
                },
              },
            },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/database/systems/20']}>
        <Routes>
          <Route
            path="/database/systems/:id"
            element={<DatabaseSystemDetailPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      (await screen.findAllByRole('heading', { name: 'Bespin' })).length,
    ).toBeGreaterThan(0);
    const raster = screen.getByLabelText('Kartographische Systemkarte');
    expect(raster).toBeTruthy();
    expect(raster.className).toContain('overflow-auto');
    expect(screen.getByText('Rastergröße:')).toBeTruthy();
    expect(screen.getByText('3 × 2')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Feld \d:\d:/ })).toHaveLength(6);
    for (const coordinate of ['1', '2', '3']) {
      expect(screen.getAllByText(coordinate).length).toBeGreaterThan(0);
    }
    const emptyCell = screen.getByRole('button', {
      name: 'Feld 2:1: Unkartographiertes Rasterfeld',
    });
    expect(emptyCell.hasAttribute('disabled')).toBe(true);
    expect(emptyCell.className).toContain('aspect-square');
    expect(raster.firstElementChild?.getAttribute('style')).toContain(
      'grid-template-columns: repeat(4, minmax(0, 1fr))',
    );
    expect(
      screen.getByRole('button', { name: /Feld 1:2: Bespin II/ }),
    ).toBeTruthy();
    const asteroidField = screen.getByRole('button', {
      name: /Feld 3:1: Asteroidengürtel/,
    });
    // STU lays the space background under every system field, the asteroid sits on top.
    expect(
      Array.from(asteroidField.querySelectorAll('img')).map((img) => img.getAttribute('src')),
    ).toEqual(['/assets/planets/800800044s.png']);
    expect(asteroidField.querySelector('span')?.style.backgroundImage).toContain('/assets/map/starmap.webp');
    expect(asteroidField.textContent).toBe('');

    fireEvent.click(
      screen.getByRole('button', { name: /Feld 1:2: Bespin II/ }),
    );
    expect(screen.getByText('Gasriese')).toBeTruthy();
    expect(screen.getByText('Planet')).toBeTruthy();
    expect(screen.getByText('Feld 1:2')).toBeTruthy();
    expect(screen.getByText(/Gelber Zwerg · Koordinaten: 1:3/)).toBeTruthy();
    expect(document.querySelector('.lg\\:grid-cols-\\[minmax\\(0\\,1fr\\)_260px\\]')).toBeTruthy();

    expect(screen.getAllByText('Cloud City').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('link', { name: 'Sternenkarte öffnen' }).getAttribute('href'),
    ).toBe('/starmap?layer=7&x=1&y=3');
    expect(
      screen.getByRole('button', { name: 'Nachricht an lando schreiben' }),
    ).toBeTruthy();
    expect(screen.getByText('Besitzerwechsel seit dem Scan')).toBeTruthy();
    expect(screen.getByText(/eigener Scan/)).toBeTruthy();
    expect(screen.getByText(/Scanner: han/)).toBeTruthy();
    expect(screen.getByText(/damaliger Besitzer: calrissian/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Scan 501 löschen' })).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Gespeicherte Oberfläche von Alte Wolkenstadt öffnen',
      }),
    );
    expect(screen.getByRole('dialog', { name: 'Gespeicherte Oberfläche' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(
      screen.queryByRole('button', { name: /navigation|kampf|bewegung/i }),
    ).toBeNull();
  });

  it('reloads after deleting an own scan and exposes no delete action for alliance scans', async () => {
    const available = {
      availability: 'AVAILABLE',
      id: 20,
      name: 'Bespin',
      layerId: 7,
      cx: 1,
      cy: 3,
      systemTypeId: 1049,
      systemTypeName: 'Gelber Zwerg',
      maxX: 1,
      maxY: 1,
      fields: [],
      colonies: [],
      scans: [
        {
          id: 501,
          colonyId: 12,
          scanner: { id: 42, username: 'han' },
          provenance: 'OWN',
          canDelete: true,
          systemId: 20,
          snapshot: {
            colonyName: 'Cloud City',
            owner: { id: 55, username: 'lando' },
            scannedAt: '2026-10-01T12:00:00.000Z',
            system: { id: 20, celestialObjectId: null },
            colonyClassId: 1,
            surface: { width: 1, height: 1, deposits: [], fields: [] },
          },
          current: { colony: null },
        },
        {
          id: 502,
          colonyId: 13,
          scanner: { id: 77, username: 'leia' },
          provenance: 'ALLIANCE',
          canDelete: false,
          systemId: 20,
          snapshot: {
            colonyName: 'Alderaan',
            owner: { id: 77, username: 'leia' },
            scannedAt: '2026-10-02T12:00:00.000Z',
            system: { id: 20, celestialObjectId: null },
            colonyClassId: 1,
            surface: { width: 1, height: 1, deposits: [], fields: [] },
          },
          current: { colony: null },
        },
      ],
    };
    apiMocks.get
      .mockResolvedValueOnce(available)
      .mockResolvedValueOnce({ ...available, scans: [available.scans[1]] });
    apiMocks.delete.mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/database/systems/20']}>
        <Routes>
          <Route path="/database/systems/:id" element={<DatabaseSystemDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Scan 501 löschen' }));
    await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/spacecraft/colony-scans/501'));
    expect(screen.queryByRole('button', { name: 'Scan 502 löschen' })).toBeNull();
    expect(await screen.findByText(/Allianz-Scan/)).toBeTruthy();
  });

  it('withholds the raster and all system details until Astrometrie succeeds', async () => {
    apiMocks.get.mockResolvedValue({ availability: 'ASTROMETRY_REQUIRED' });

    render(
      <MemoryRouter initialEntries={['/database/systems/20']}>
        <Routes>
          <Route
            path="/database/systems/:id"
            element={<DatabaseSystemDetailPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        /noch nicht erfolgreich vollständig kartographiert/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Kartographische Systemkarte')).toBeNull();
    expect(screen.queryByText('Bespin')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: '← Sternensysteme' })
        .getAttribute('href'),
    ).toBe('/database?view=systems');
  });

  it('shows the Sternensysteme catalog with non-openable masked entries', async () => {
    apiMocks.get.mockImplementation((url: string) => {
      if (url === '/database/systems') {
        return Promise.resolve({
          layers: [
            {
              id: 7,
              name: 'Kern',
              entries: [
                {
                  discovered: true,
                  name: 'Bespin',
                  cx: 1,
                  cy: 3,
                  systemTypeName: 'Gelber Zwerg',
                  discoveredAt: '2026-10-01T12:00:00.000Z',
                  systemId: 20,
                },
                { discovered: false, name: '???' },
              ],
            },
          ],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Sternensysteme' }),
    );

    expect(await screen.findByText('Kern')).toBeTruthy();
    const layers = screen.getByRole('combobox', { name: 'Kartenebene' });
    expect(Array.from(layers.querySelectorAll('option')).map((option) => option.textContent)).toEqual(['Kern']);
    expect(screen.getByText('Bespin')).toBeTruthy();
    expect(screen.getAllByText('???')).toHaveLength(3);
    expect(screen.queryByRole('link', { name: '???' })).toBeNull();
  });

  describe('Statistiken', () => {
    const statistics = (unit: string, points: number) => ({
      unit,
      metrics: [
        {
          key: 'players',
          title: 'Spieler',
          series: [
            { key: 'active', label: 'Aktiv (24 h)' },
            { key: 'inactive', label: 'Inaktiv' },
            { key: 'vacation', label: 'Urlaub' },
          ],
          points: Array.from({ length: points }, (_, i) => ({
            t: new Date(2026, 2, 2 + i, 8, 0).toISOString(),
            values: { active: 2 + i, inactive: 1, vacation: 0 },
          })),
        },
      ],
    });

    function openStatistics(points = 3) {
      apiMocks.get.mockImplementation((url: string) => {
        if (url.startsWith('/database/statistics?unit=')) {
          return Promise.resolve(statistics(url.split('=')[1], points));
        }
        throw new Error(`Unexpected URL ${url}`);
      });
      render(
        <MemoryRouter initialEntries={['/database?view=statistics']}>
          <DatabasePage />
        </MemoryRouter>,
      );
    }

    it('opens from the hub entry and reloads when the time unit changes', async () => {
      apiMocks.get.mockImplementation((url: string) => {
        if (url === '/database/overview') {
          return Promise.resolve({ sections: [] });
        }
        return Promise.resolve(statistics('tick', 3));
      });
      render(
        <MemoryRouter>
          <DatabasePage />
        </MemoryRouter>,
      );

      fireEvent.click(
        await screen.findByRole('button', { name: 'Statistiken' }),
      );
      expect(
        await screen.findByRole('heading', { name: 'Spieler' }),
      ).toBeTruthy();
      expect(apiMocks.get).toHaveBeenCalledWith(
        '/database/statistics?unit=tick',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Täglich' }));
      await waitFor(() =>
        expect(apiMocks.get).toHaveBeenCalledWith(
          '/database/statistics?unit=daily',
        ),
      );
      expect(
        screen
          .getByRole('button', { name: 'Täglich' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    });

    it('renders a stacked area chart with a legend per series', async () => {
      openStatistics();

      expect(await screen.findByRole('img', { name: 'Spieler' })).toBeTruthy();
      expect(document.querySelectorAll('svg path[data-series]')).toHaveLength(
        3,
      );
      for (const label of ['Aktiv (24 h)', 'Inaktiv', 'Urlaub']) {
        expect(screen.getByText(label)).toBeTruthy();
      }
    });

    it('shows time and all series values in a tooltip on hover', async () => {
      openStatistics();
      await screen.findByRole('img', { name: 'Spieler' });

      fireEvent.mouseEnter(screen.getAllByTestId('chart-hover')[1]);

      const tooltip = screen.getByRole('tooltip');
      expect(tooltip.textContent).toContain('03.03.');
      expect(tooltip.textContent).toContain('Aktiv (24 h)');
      expect(tooltip.textContent).toContain('3');
      expect(tooltip.textContent).toContain('Inaktiv');
    });

    it('thins the time axis out without rotating labels or letting them overlap', async () => {
      openStatistics(40);
      const chart = await screen.findByRole('img', { name: 'Spieler' });

      const labels = Array.from(chart.querySelectorAll('text[data-axis="x"]'));
      expect(labels.length).toBeGreaterThanOrEqual(2);
      expect(labels.length).toBeLessThan(8);
      expect(chart.querySelectorAll('text[transform]')).toHaveLength(0);
      const xs = labels.map((label) => Number(label.getAttribute('x')));
      const gaps = xs.slice(1).map((value, i) => value - xs[i]);
      // Ein Tick-Label ("03.03. 08:00") ist knapp 80 Einheiten breit.
      for (const gap of gaps) expect(gap).toBeGreaterThan(80);
    });

    describe('on a narrow viewport', () => {
      const originalObserver = globalThis.ResizeObserver;
      afterEach(() => {
        globalThis.ResizeObserver = originalObserver;
      });

      it('sizes the chart to the container and drops axis labels that no longer fit', async () => {
        globalThis.ResizeObserver = class {
          constructor(private callback: ResizeObserverCallback) {}
          observe(target: Element) {
            this.callback(
              [{ contentRect: { width: 300 } } as ResizeObserverEntry],
              this as unknown as ResizeObserver,
            );
            void target;
          }
          unobserve() {
            // nicht benötigt
          }
          disconnect() {
            // nicht benötigt
          }
        } as unknown as typeof ResizeObserver;

        openStatistics(40);
        const chart = await screen.findByRole('img', { name: 'Spieler' });

        await waitFor(() =>
          expect(chart.getAttribute('viewBox')).toBe('0 0 300 240'),
        );
        const labels = chart.querySelectorAll('text[data-axis="x"]');
        expect(labels.length).toBeGreaterThanOrEqual(2);
        expect(labels.length).toBeLessThanOrEqual(3);
      });
    });

    it('explains that data is still being collected when fewer than two snapshots exist', async () => {
      openStatistics(1);

      expect(
        await screen.findByText(/Noch nicht genug Messpunkte/),
      ).toBeTruthy();
      expect(screen.queryByRole('img', { name: 'Spieler' })).toBeNull();
    });
  });
});

describe('DatabasePage crew overview', () => {
  const member = (overrides: Record<string, unknown>) => ({
    id: 1,
    name: 'Anna',
    rank: 'CADET',
    rankLabel: 'Kadett',
    speciesLabel: 'Duros',
    rankExpertise: 0,
    highestExpertise: 0,
    skills: [],
    position: null,
    positionLabel: null,
    location: null,
    inEscapePod: false,
    onForeignStation: false,
    onForeignStationInactive: false,
    portraitUrl: null,
    ...overrides,
  });
  const place = (type: string, name: string, extra: Record<string, unknown> = {}) => ({
    type, id: 5, name, own: true, shipClassId: null, shipClassKey: null, sector: null, planet: null, ...extra,
  });
  const crewDto = () => ({
    members: [
      member({
        id: 1, name: 'Anna', rank: 'ENSIGN', rankLabel: 'Fähnrich', rankExpertise: 300, highestExpertise: 400,
        skills: [{ position: 'CAPTAIN', positionLabel: 'Captain', rank: 'ENSIGN', rankLabel: 'Fähnrich', expertise: 400 }],
        position: 'CAPTAIN', positionLabel: 'Captain',
        location: place('SHIP', 'Falke', { shipClassId: 3, shipClassKey: 'X', sector: { scope: 'GALAXY', locationId: 1, layerId: 1, x: 2, y: 3 } }),
      }),
      member({ id: 2, name: 'Bert', location: place('COLONY', 'Heimat', { planet: { classId: 201, name: null, objectType: null } }) }),
      member({ id: 3, name: 'Cleo', location: place('ESCAPE_POD', 'Altschiff'), inEscapePod: true }),
      member({
        id: 4, name: 'Dora', location: place('STATION', 'Fremdbasis', { own: false }),
        onForeignStation: true, onForeignStationInactive: true,
      }),
    ],
    ranks: [
      { rank: 'CADET', label: 'Kadett', expertise: 0 },
      { rank: 'ENSIGN', label: 'Fähnrich', expertise: 300 },
    ],
    positions: [{ position: 'CAPTAIN', label: 'Captain' }],
  });

  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.get.mockImplementation((url: string) =>
      url === '/database/crew'
        ? Promise.resolve(crewDto())
        : Promise.resolve({ settlers: 0, colonies: 0, ships: 0, totalTechs: 0, sections: [] }),
    );
  });

  const open = async () => {
    render(
      <MemoryRouter initialEntries={['/database?view=crew']}>
        <DatabasePage />
      </MemoryRouter>,
    );
    await screen.findByText('Anna');
  };
  const names = () =>
    screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'));

  it('opens a crew member\'s details from the list and returns to the filtered list (STU SHOW_CREWMAN_DETAILS)', async () => {
    apiMocks.get.mockImplementation((url: string) =>
      url === '/database/crew'
        ? Promise.resolve(crewDto())
        : url.startsWith('/database/crew/2')
          ? Promise.resolve({
              member: { ...member({ id: 2, name: 'Bert', location: place('COLONY', 'Heimat') }), gender: 'MALE', genderLabel: 'männlich', promotion: null },
              nextRank: null, skills: [], profile: { axes: [], rings: [] }, log: [],
            })
          : Promise.resolve({ settlers: 0, colonies: 0, ships: 0, totalTechs: 0, sections: [] }),
    );
    await open();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ber' } });
    fireEvent.click(screen.getByRole('button', { name: 'Details zu Bert' }));

    expect(await screen.findByRole('heading', { name: 'Bert' })).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/database/crew/2?count=5');
    expect(screen.getByText('Datenbank / Crew / Bert')).toBeTruthy();
    expect(screen.getByText('Keine Positionsexpertise vorhanden')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Zurück zur Crew' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Bert' })).toBeNull());
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ber');
  });

  it('lists the crew as STU cards by highest expertise with place, rank and skills', async () => {
    await open();

    expect(names()).toEqual(['Anna', 'Bert', 'Cleo', 'Dora']);
    expect(screen.getByText('4 von 4 Crewmitgliedern')).toBeTruthy();
    const row = screen.getByRole('article', { name: 'Anna' });
    expect(within(row).getAllByText('Fähnrich')).toHaveLength(2);
    expect(within(row).getByText('Dient als Captain')).toBeTruthy();
    expect(within(row).getByText('Duros')).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Falke' }).getAttribute('href')).toBe('/spacecraft/5');
    expect(within(row).getByText('2|3')).toBeTruthy();
    expect(within(row).getByText('400 XP')).toBeTruthy();
    // Foreign station: no link to a ship the player cannot open.
    expect(within(screen.getByRole('article', { name: 'Dora' })).queryByRole('link')).toBeNull();
    // Colony crew shows the planet like STU.
    const bert = screen.getByRole('article', { name: 'Bert' });
    expect(within(bert).getByText('Auf der Kolonie stationiert')).toBeTruthy();
    expect(bert.querySelector('img[src*="planets"], img[src*="SWU_PLANETS"]')).toBeTruthy();
    expect(within(bert).getByText('Noch keine Erfahrung')).toBeTruthy();
  });

  it('filters by name, place, rank, position and the station flags, and counts the hits', async () => {
    await open();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ber' } });
    expect(names()).toEqual(['Bert']);
    expect(screen.getByText('1 von 4 Crewmitgliedern')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter leeren' }));

    fireEvent.change(screen.getByLabelText('Kolonie'), { target: { value: 'heim' } });
    expect(names()).toEqual(['Bert']);
    fireEvent.click(screen.getByRole('button', { name: 'Filter leeren' }));

    fireEvent.click(screen.getByLabelText('Fähnrich'));
    expect(names()).toEqual(['Anna']);
    fireEvent.click(screen.getByRole('button', { name: 'Filter leeren' }));

    fireEvent.click(screen.getByLabelText('Captain'));
    expect(names()).toEqual(['Anna']);
    fireEvent.click(screen.getByRole('button', { name: 'Filter leeren' }));

    fireEvent.click(screen.getByLabelText('Nur Rettungskapseln'));
    expect(names()).toEqual(['Cleo']);
    fireEvent.click(screen.getByRole('button', { name: 'Filter leeren' }));

    fireEvent.click(screen.getByLabelText('Auf fremden Stationen nicht im Einsatz'));
    expect(names()).toEqual(['Dora']);
    fireEvent.click(screen.getByLabelText('Auf fremden Stationen nicht im Einsatz'));
    fireEvent.click(screen.getByLabelText('Auf fremden Stationen'));
    expect(names()).toEqual(['Dora']);
    expect(screen.getByText('1 von 4 Crewmitgliedern')).toBeTruthy();
  });

  it('sorts by name and by rank', async () => {
    await open();

    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: 'rank' } });
    expect(names()[0]).toBe('Anna');
    fireEvent.change(screen.getByLabelText('Sortierung'), { target: { value: 'ship' } });
    expect(names()).toEqual(['Bert', 'Cleo', 'Anna', 'Dora']);
  });

  it('dismisses the selection only after a confirmation and reloads the list', async () => {
    apiMocks.post.mockResolvedValue({ dismissed: 2, skippedIds: [], removedEscapePods: 1 });
    await open();

    fireEvent.click(screen.getByRole('button', { name: 'Entlassen' }));
    fireEvent.click(screen.getByLabelText('Bert auswählen'));
    // A click on the card selects like STU's dismiss mode.
    fireEvent.click(screen.getByRole('article', { name: 'Cleo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen (2)' }));
    expect(apiMocks.post).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toContain('2 Crewmitglied(er) endgültig entlassen');

    apiMocks.get.mockImplementation(() =>
      Promise.resolve({ ...crewDto(), members: crewDto().members.filter((entry) => entry.id !== 2 && entry.id !== 3) }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ja, entlassen' }));

    await waitFor(() => expect(names()).toEqual(['Anna', 'Dora']));
    expect(apiMocks.post).toHaveBeenCalledWith('/database/crew/dismiss', { crewIds: [2, 3] });
    expect(screen.getByRole('status').textContent).toContain('2 Crewmitglied(er) entlassen');
    expect(screen.getByRole('status').textContent).toContain('1 leere Rettungskapsel(n) entfernt');
  });

  it('keeps the list when the dismissal is cancelled or fails', async () => {
    apiMocks.post.mockRejectedValue(new Error('Entlassen nicht möglich'));
    await open();

    fireEvent.click(screen.getByRole('button', { name: 'Entlassen' }));
    fireEvent.click(screen.getByLabelText('Bert auswählen'));
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(apiMocks.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ja, entlassen' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Entlassen nicht möglich');
    expect(names()).toEqual(['Anna', 'Bert', 'Cleo', 'Dora']);
  });

  it('offers the crew view in the database hub', async () => {
    apiMocks.get.mockImplementation((url: string) =>
      url === '/database/crew'
        ? Promise.resolve(crewDto())
        : Promise.resolve({ settlers: 0, colonies: 0, ships: 0, totalTechs: 0, sections: [] }),
    );
    render(
      <MemoryRouter>
        <DatabasePage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Crew' }));

    expect(await screen.findByText('Anna')).toBeTruthy();
  });
});
