import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SpacecraftDetailDto } from '@swuniverse/shared';
import { DockingPanel } from './DockingPanel';

const apiMocks = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const base = { id: 2, name: 'Falke' } as SpacecraftDetailDto;

function renderPanel(ship: Partial<SpacecraftDetailDto>, onChanged = vi.fn()) {
  render(
    <MemoryRouter>
      <DockingPanel ship={{ ...base, ...ship } as SpacecraftDetailDto} onChanged={onChanged} />
    </MemoryRouter>,
  );
  return onChanged;
}

describe('DockingPanel', () => {
  beforeEach(() => {
    apiMocks.post.mockReset();
    apiMocks.get.mockReset().mockResolvedValue(null);
  });

  it('offers the trade transfer window only when docked at a trade post (STU dockedOnTradepost)', async () => {
    apiMocks.get.mockResolvedValue({ tradePostId: 4, tradePostName: 'The Roost' });
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Roost' });

    expect(await screen.findByRole('button', { name: 'Handelstransferfenster öffnen' })).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/trade/spacecraft/2/post');
  });

  it('shows no trade entry when docked elsewhere', async () => {
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Werft' });

    await waitFor(() => expect(apiMocks.get).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Handelstransferfenster öffnen' })).toBeNull();
  });

  it('renders nothing for an undocked ship', () => {
    renderPanel({ kind: 'SHIP', dockedAtId: null });
    expect(screen.queryByText('Angedockt')).toBeNull();
  });

  it('lets a docked ship undock', async () => {
    apiMocks.post.mockResolvedValue({ message: 'Abdockvorgang abgeschlossen', shipIds: [2] });
    const onChanged = renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Hoth-Depot' });
    fireEvent.click(screen.getByRole('button', { name: /Abdocken/ }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/undock', {}));
    expect(await screen.findByText('Abdockvorgang abgeschlossen')).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it('links to the station only when the viewer owns it (STU "Zu Station wechseln")', () => {
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Hoth-Depot', dockedAtOwned: true });
    expect(screen.getByRole('link', { name: 'Zu Station wechseln' }).getAttribute('href')).toBe('/spacecraft/9');
  });

  it('hides the station link at a foreign station', () => {
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Roost', dockedAtOwned: false });
    expect(screen.queryByRole('link', { name: 'Zu Station wechseln' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Abdocken' })).toBeTruthy();
  });

  it('lists the per-ship result of a fleet undock', async () => {
    apiMocks.post.mockResolvedValue({
      message: 'Flottenbefehl ausgeführt: Abdocken von Hoth-Depot',
      shipIds: [2],
      ships: [
        { shipId: 2, name: 'Falke', status: 'undocked', reason: null },
        { shipId: 3, name: 'Adler', status: 'skipped', reason: 'Nicht genügend Crew vorhanden' },
        { shipId: 4, name: 'Kondor', status: 'aborted', reason: 'Nicht genügend Energie vorhanden' },
      ],
    });
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Hoth-Depot' });
    fireEvent.click(screen.getByRole('button', { name: /Abdocken/ }));
    const list = await screen.findByRole('status');
    expect(list.textContent).toContain('Flottenbefehl ausgeführt: Abdocken von Hoth-Depot');
    expect(list.textContent).toContain('Falke: abgedockt');
    expect(list.textContent).toContain('Adler: übersprungen – Nicht genügend Crew vorhanden');
    expect(list.textContent).toContain('Kondor: abgebrochen – Nicht genügend Energie vorhanden');
  });

  it('lets a station undock one or all ships', async () => {
    apiMocks.post.mockResolvedValue({ message: 'ok', shipIds: [] });
    renderPanel({
      kind: 'STATION',
      dockCapacity: 2,
      dockedShips: [
        { id: 5, name: 'Adler', shipClassId: 1, shipClassName: 'Korvette', hull: 5, hullMax: 10 },
      ],
    });
    expect(screen.getByRole('heading', { name: /Angedockte Schiffe/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adler abdocken' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/docked/5/undock', {}),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Alle abdocken' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/docked/undock-all', {}),
    );
  });

  it('opens the beam dialog for a docked ship from the station', async () => {
    apiMocks.get.mockResolvedValue({ sourceCargo: [], targetCargo: [] });
    renderPanel({
      kind: 'STATION',
      dockCapacity: 2,
      dockedShips: [
        { id: 5, name: 'Adler', shipClassId: 1, shipClassName: 'Korvette', hull: 5, hullMax: 10 },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Fracht an Adler beamen' }));
    expect(await screen.findByRole('dialog', { name: 'Fracht an Adler übergeben' })).toBeTruthy();
    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith(
        '/spacecraft/2/cargo/ship-transfer-quote?targetShipId=5&direction=TO_TARGET',
      ),
    );
  });

  it('shows the backend error', async () => {
    apiMocks.post.mockImplementation(() => Promise.reject(new Error('Zum Abdocken wird 1 Energie benötigt')));
    renderPanel({ kind: 'SHIP', dockedAtId: 9, dockedAtName: 'Depot' });
    fireEvent.click(screen.getByRole('button', { name: /Abdocken/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('1 Energie');
  });
});
