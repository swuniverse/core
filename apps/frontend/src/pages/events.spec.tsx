import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { EventsPage } from './events';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../services/api', () => ({ api: apiMocks }));

const eventResponse = {
  events: [
    {
      id: 7,
      type: 'SHIP',
      text: '[color=#f80][b]Falke[/b][/color] wurde zerstört.',
      scope: 'GALAXY',
      layerId: 3,
      systemId: null,
      x: 4,
      y: 8,
      locationId: null,
      location: null,
      createdAt: '2026-10-13T10:00:00.000Z',
    },
  ],
  counts: {
    SHIP: 3,
    STATION: 0,
    COLONY: 0,
    ALLIANCE: 0,
    OTHER: 0,
  },
};

function Location() {
  return <output data-testid="location">{useLocation().search}</output>;
}

function renderPage(initialEntry = '/events') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/events"
          element={
            <>
              <EventsPage />
              <Location />
            </>
          }
        />
        <Route path="/starmap" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('EventsPage', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.get.mockResolvedValue(eventResponse);
  });

  it('loads stable URL filters, counts, and event results', async () => {
    renderPage('/events?type=SHIP&q=imperial&limit=50');

    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith(
        '/events/recent?type=SHIP&search=imperial&limit=50',
      ),
    );

    expect(screen.getByLabelText('Ereignistyp')).toHaveProperty(
      'value',
      'SHIP',
    );
    expect(screen.getByLabelText('Suche')).toHaveProperty('value', 'imperial');
    expect(screen.getByLabelText('Ergebnislimit')).toHaveProperty(
      'value',
      '50',
    );
    expect(screen.getByText('Schiffe: 3')).toBeTruthy();
    expect(screen.getByText('Station: 0')).toBeTruthy();
    expect(screen.getByText('Kolonie: 0')).toBeTruthy();
    expect(screen.getByText('Diplomatie: 0')).toBeTruthy();
    expect(screen.getByText('Sonstiges: 0')).toBeTruthy();
    expect(screen.queryByText('Systemeintritte: 1')).toBeNull();
    const falke = screen.getByText('Falke');
    expect(falke.tagName).toBe('STRONG');
    expect(falke.parentElement?.style.color).toBe('rgb(255, 136, 0)');
    expect(falke.closest('p')?.textContent).toBe('Falke wurde zerstört.');
    expect(await screen.findByText('/ Ereignisse')).toBeTruthy();
    expect(document.title).toBe('Ereignisse · Star Wars Universe');
  });

  it('updates the URL and request when filters change', async () => {
    renderPage();

    await waitFor(() => expect(apiMocks.get).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Ereignistyp'), {
      target: { value: 'SHIP' },
    });
    fireEvent.change(screen.getByLabelText('Suche'), {
      target: { value: 'scout' },
    });
    fireEvent.change(screen.getByLabelText('Ergebnislimit'), {
      target: { value: '50' },
    });

    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenLastCalledWith(
        '/events/recent?type=SHIP&search=scout&limit=50',
      ),
    );
  });

  it('filters diplomacy events by ALLIANCE and preserves the other filters', async () => {
    const allianceResponse = {
      events: [
        {
          id: 8,
          type: 'ALLIANCE',
          text: 'Alderaan und Naboo schließen Frieden',
          scope: null,
          layerId: null,
          systemId: null,
          x: null,
          y: null,
          locationId: null,
          location: null,
          createdAt: '2026-10-13T11:00:00.000Z',
        },
      ],
      counts: { ...eventResponse.counts, ALLIANCE: 1 },
    };
    apiMocks.get
      .mockResolvedValueOnce(eventResponse)
      .mockResolvedValueOnce(allianceResponse);
    renderPage('/events?q=Frieden&limit=50');

    expect(await screen.findByText('Falke')).toBeTruthy();
    const filter = screen.getByLabelText('Ereignistyp');
    expect(
      within(filter).getByRole('option', { name: 'Diplomatie' }),
    ).toHaveProperty('value', 'ALLIANCE');
    fireEvent.change(filter, { target: { value: 'ALLIANCE' } });

    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenLastCalledWith(
        '/events/recent?type=ALLIANCE&search=Frieden&limit=50',
      ),
    );
    expect(screen.getByTestId('location').textContent).toBe(
      '?type=ALLIANCE&q=Frieden&limit=50',
    );
    expect(filter).toHaveProperty('value', 'ALLIANCE');
    const event = await screen.findByText(
      'Alderaan und Naboo schließen Frieden',
    );
    expect(screen.getByText('Diplomatie: 1')).toBeTruthy();
    expect(screen.queryByText('Falke')).toBeNull();
    const result = event.closest('li');
    expect(result).not.toBeNull();
    expect(within(result as HTMLElement).getByText('Diplomatie')).toBeTruthy();
  });

  it.each([
    ['STATION', 'Station', 'Der Handelsposten in Sektor 2|3 wurde verlassen.'],
    ['COLONY', 'Kolonie', 'Das Gebäude Mine auf Kolonie Hoth wurde von der Falke zerstört'],
  ])('filters %s events and shows their count', async (type, label, text) => {
    apiMocks.get.mockResolvedValueOnce(eventResponse).mockResolvedValueOnce({
      events: [{ ...eventResponse.events[0], id: 9, type, text }],
      counts: { ...eventResponse.counts, [type]: 1 },
    });
    renderPage('/events');

    expect(await screen.findByText('Falke')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ereignistyp'), {
      target: { value: type },
    });

    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenLastCalledWith(
        `/events/recent?type=${type}&limit=20`,
      ),
    );
    const event = await screen.findByText(text);
    expect(screen.getByText(`${label}: 1`)).toBeTruthy();
    expect(screen.queryByText('Falke')).toBeNull();
    expect(
      within(event.closest('li') as HTMLElement).getByText(label),
    ).toBeTruthy();
  });

  it('renders a clear empty state', async () => {
    apiMocks.get.mockResolvedValueOnce({
      events: [],
      counts: eventResponse.counts,
    });
    renderPage('/events?q=missing');

    expect(
      await screen.findByText(
        'Keine Ereignisse entsprechen den aktuellen Filtern.',
      ),
    ).toBeTruthy();
  });

  it('only offers safe galaxy targets', async () => {
    renderPage();

    const galaxyLink = await screen.findByRole('link', { name: '4|8' });
    expect(galaxyLink.getAttribute('href')).toBe('/starmap?layer=3&x=4&y=8');
  });
});
