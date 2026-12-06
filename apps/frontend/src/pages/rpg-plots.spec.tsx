import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { RpgPlotDto, UserProfile } from '@swuniverse/shared';
import { useAuthStore } from '../stores/auth.store';
import {
  RpgPlotCreatePage,
  RpgPlotDetailPage,
  RpgPlotListPage,
} from './rpg-plots';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../services/api', () => ({ api: apiMocks }));

const user = {
  id: 7,
  username: 'Leia',
  email: 'leia@example.test',
  prestige: 0,
  createdAt: '2026-10-28T00:00:00.000Z',
  isAdmin: false,
  permissions: [],
} satisfies UserProfile;

const plotPost = {
  id: 42,
  title: '',
  body: 'Rebel briefing',
  category: 'ROLEPLAY',
  commentCount: 0,
  rating: 0,
  positiveCount: 0,
  totalCount: 0,
  createdAt: '2026-10-28T12:00:00.000Z',
  authorId: 8,
  author: { username: 'Han' },
  plotId: 11,
  plot: { id: 11, title: 'Echo Base Rescue' },
};

const plot: RpgPlotDto = {
  id: 11,
  title: 'Echo Base Rescue',
  description: '[b]Briefing[/b]',
  creatorId: user.id,
  creatorName: user.username,
  startedAt: '2026-10-28T10:00:00.000Z',
  endedAt: null,
  postCount: 1,
  members: [
    { userId: user.id, username: user.username, avatar: '/uploads/leia.png', faction: null, joinedAt: '2026-10-28T10:00:00.000Z' },
    { userId: 8, username: 'Han', avatar: null, faction: null, joinedAt: '2026-10-28T11:00:00.000Z' },
  ],
};

function plotDetailApi(url: string) {
  if (url === '/rpg/plots/11') return Promise.resolve(plot);
  if (url === '/holonet?plotId=11&page=1') {
    return Promise.resolve({ data: [plotPost], total: 1, page: 1, limit: 20 });
  }
  if (url === '/holonet/42/comments') return Promise.resolve({ data: [], total: 0, page: 1, limit: 20 });
  if (url === '/holonet/42/my-rating') return Promise.resolve(0);
  return Promise.reject(new Error(`Unexpected URL ${url}`));
}

function renderDetail() {
  render(
    <MemoryRouter initialEntries={['/holonet/plots/11']}>
      <Routes>
        <Route path="/holonet/plots/:id" element={<RpgPlotDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ accessToken: 'token', refreshToken: 'refresh', user });
});

it('lists all plots and switches to plots the player writes on', async () => {
  apiMocks.get.mockImplementation((url: string) => {
    if (url === '/rpg/plots?page=1') {
      return Promise.resolve({ data: [plot], page: 1, pageSize: 20, totalItems: 1, totalPages: 1 });
    }
    if (url === '/rpg/plots/mine?page=1') {
      return Promise.resolve({ data: [{ ...plot, id: 12 }], page: 1, pageSize: 20, totalItems: 1, totalPages: 1 });
    }
    throw new Error(`Unexpected URL ${url}`);
  });

  render(
    <MemoryRouter>
      <RpgPlotListPage />
    </MemoryRouter>,
  );

  expect(await screen.findByRole('link', { name: 'Echo Base Rescue' })).toBeTruthy();
  expect(screen.getByText(/1 Beiträg\(e\) von 2 Spieler\(n\)/)).toBeTruthy();
  expect(screen.getByText('Aktiv')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Leia Avatar' }).getAttribute('src')).toBe('/uploads/leia.png');
  fireEvent.click(screen.getByRole('button', { name: 'Meine Plots' }));
  await waitFor(() => expect(apiMocks.get).toHaveBeenCalledWith('/rpg/plots/mine?page=1'));
});

it('shows the end date of ended plots', async () => {
  apiMocks.get.mockResolvedValue({
    data: [{ ...plot, endedAt: '2026-11-30T12:00:00.000Z', postCount: 0 }],
    page: 1, pageSize: 20, totalItems: 1, totalPages: 1,
  });

  render(
    <MemoryRouter>
      <RpgPlotListPage />
    </MemoryRouter>,
  );

  expect(await screen.findByText('Beendet am 30.11.2026')).toBeTruthy();
  expect(screen.getByText(/0 Beiträg\(e\) von 2 Spieler\(n\)/)).toBeTruthy();
  expect(await screen.findByText('/ HoloNet / RPG-Plots')).toBeTruthy();
  expect(document.title).toBe('RPG-Plots · Star Wars Universe');
});

it('creates a plot from the dedicated form', async () => {
  apiMocks.post.mockResolvedValue(plot);

  render(
    <MemoryRouter initialEntries={['/holonet/plots/new']}>
      <Routes>
        <Route path="/holonet/plots/new" element={<RpgPlotCreatePage />} />
        <Route path="/holonet/plots/:id" element={<div>Plot angelegt</div>} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.change(screen.getByLabelText('Titel'), { target: { value: plot.title } });
  expect(screen.getByText('/ HoloNet / RPG-Plots / Plot anlegen')).toBeTruthy();
  expect(document.title).toBe('Plot anlegen · Star Wars Universe');
  fireEvent.change(screen.getByLabelText('Beschreibung'), {
    target: { value: plot.description },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Plot anlegen' }));

  await waitFor(() =>
    expect(apiMocks.post).toHaveBeenCalledWith('/rpg/plots', {
      title: plot.title,
      description: plot.description,
    }),
  );
  expect(await screen.findByText('Plot angelegt')).toBeTruthy();
});

it('shows plot posts with the HoloNet card including rating and comments', async () => {
  apiMocks.get.mockImplementation(plotDetailApi);

  renderDetail();

  const card = await screen.findByRole('article', { name: 'Beitrag #42' });
  expect(within(card).getByText('Rebel briefing')).toBeTruthy();
  expect(within(card).getByRole('link', { name: 'Profil von Han öffnen' })).toBeTruthy();
  expect(screen.queryByText('/ HoloNet / Archiv')).toBeNull();
  expect(screen.queryByText('Suche')).toBeNull();

  fireEvent.click(within(card).getByRole('button', { name: 'Kommentare (0)' }));
  expect(await within(card).findByText('Noch keine Kommentare.')).toBeTruthy();
  expect(within(card).getByRole('button', { name: '+' })).toBeTruthy();
  expect(apiMocks.get).toHaveBeenCalledWith('/holonet/42/comments');
});

it('lets the plot creator add a post by its ID', async () => {
  apiMocks.get.mockImplementation(plotDetailApi);
  apiMocks.post.mockResolvedValueOnce({ assigned: true }).mockResolvedValueOnce({ id: 3, status: 'PENDING' });

  renderDetail();

  fireEvent.change(await screen.findByLabelText('Beitrag-ID'), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Beitrag hinzufügen' }));
  await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/holonet/7/plots', { plotId: 11 }));
  expect(await screen.findByText('Beitrag #7 wurde hinzugefügt')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Beitrag-ID'), { target: { value: '9' } });
  fireEvent.click(screen.getByRole('button', { name: 'Beitrag hinzufügen' }));
  expect(await screen.findByText('Antrag für Beitrag #9 wurde an den Autor gesendet')).toBeTruthy();
});

it('shows plot details and lets the creator manage writers', async () => {
  apiMocks.get.mockImplementation(plotDetailApi);
  apiMocks.post.mockResolvedValue({});
  apiMocks.delete.mockResolvedValue({});

  renderDetail();

  expect(await screen.findByText('Briefing')).toBeTruthy();
  expect(screen.getByText('Ersteller: Leia')).toBeTruthy();
  expect(await screen.findByText('Rebel briefing')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Spieler-ID'), { target: { value: '9' } });
  fireEvent.click(screen.getByRole('button', { name: 'Schreiber hinzufügen' }));
  await waitFor(() =>
    expect(apiMocks.post).toHaveBeenCalledWith('/rpg/plots/11/members', { userId: 9 }),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Han entfernen' }));
  await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/rpg/plots/11/members/8'));
  expect(await screen.findByText('/ HoloNet / RPG-Plots / Echo Base Rescue')).toBeTruthy();
  expect(document.title).toBe('Echo Base Rescue · Star Wars Universe');
});

it('offers a quick PM to other writers but not to the own account', async () => {
  apiMocks.get.mockImplementation((url: string) =>
    url === '/rpg/plots/11'
      ? Promise.resolve(plot)
      : Promise.resolve({ data: [], total: 0, page: 1, limit: 20 }),
  );

  render(
    <MemoryRouter initialEntries={['/holonet/plots/11']}>
      <Routes>
        <Route path="/holonet/plots/:id" element={<RpgPlotDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Nachricht an Han schreiben' }));
  expect(screen.getByText(/Empfänger:/).textContent).toContain('(8)');
  expect(screen.queryByRole('button', { name: 'Nachricht an Leia schreiben' })).toBeNull();
});
