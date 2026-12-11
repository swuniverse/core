import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { TradeDroidMarket } from './TradeDroidMarket';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const auction = (overrides = {}) => ({
  id: 4, name: 'B1-4711', rankLabel: 'Leutnant', skills: [{ position: 'TECHNICAL', expertise: 2500 }, { position: 'SCIENCE', expertise: 40 }],
  currency: { commodityId: 2, commodityName: 'Doonium' }, bidder: null, amount: 0, isOwnBid: false, endsAt: '2026-12-13T02:00:00.000Z', ...overrides,
});
const market = (overrides = {}) => ({
  hasLicense: true, tradePostName: 'The Roost', prestige: 70, account: [{ commodityId: 2, amount: 55 }], auctions: [auction()], sold: [], ...overrides,
});
const show = () => render(<MemoryRouter><TradeDroidMarket /></MemoryRouter>);

describe('TradeDroidMarket', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue(market());
    apiMocks.post.mockReset();
  });

  it('shows the droid, its experience and what the player can bid', async () => {
    show();
    expect(await screen.findByText(/Technik 2.500, Wissenschaft 40/)).toBeTruthy();
    expect(screen.getByText('(Leutnant)')).toBeTruthy();
    expect(screen.getByText(/Kein Gebot/)).toBeTruthy();
    expect(screen.getByText('Verfügbar: 55 Doonium')).toBeTruthy();
  });

  it('suggests the next bid, sends it and reloads', async () => {
    apiMocks.get.mockResolvedValue(market({ auctions: [auction({ amount: 30, bidder: { id: 9, name: 'Lando' } })] }));
    apiMocks.post.mockResolvedValue({ message: 'Du bist mit 31 Doonium aktuell Meistbietender' });
    show();
    expect((await screen.findByRole('spinbutton', { name: 'Gebot für B1-4711' }) as HTMLInputElement).value).toBe('31');
    apiMocks.get.mockResolvedValue(market({ auctions: [auction({ amount: 31, bidder: { id: 1, name: 'Han' }, isOwnBid: true })] }));
    fireEvent.click(screen.getByRole('button', { name: 'Auf B1-4711 bieten' }));
    expect((await screen.findByRole('status')).textContent).toContain('Meistbietender');
    expect(apiMocks.post).toHaveBeenCalledWith('/trade/droid-market/4/bid', { amount: 31 });
    expect(await screen.findByText('Du')).toBeTruthy();
    expect((screen.getByRole('spinbutton', { name: 'Gebot für B1-4711' }) as HTMLInputElement).value).toBe('32');
  });

  it('blocks bids that do not exceed the current one and reports refusals', async () => {
    apiMocks.get.mockResolvedValue(market({ auctions: [auction({ amount: 30, currency: null })] }));
    apiMocks.post.mockRejectedValue(new Error('Du hast nicht genügend Ansehen'));
    show();
    expect(await screen.findByText('Verfügbar: 70 Ansehen')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Auf B1-4711 bieten' }) as HTMLButtonElement;
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Gebot für B1-4711' }), { target: { value: '30' } });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Gebot für B1-4711' }), { target: { value: '80' } });
    fireEvent.click(button);
    expect((await screen.findByRole('alert')).textContent).toBe('Du hast nicht genügend Ansehen');
  });

  it('lists sold droids, and stays hidden without a license', async () => {
    apiMocks.get.mockResolvedValue(market({ auctions: [], sold: [{ ...auction({ amount: 12, bidder: { id: 9, name: 'Lando' } }), soldAt: '2026-12-10T02:00:00.000Z' }] }));
    const { unmount } = show();
    expect(await screen.findByText('Derzeit stehen keine Droiden zum Verkauf.')).toBeTruthy();
    expect(screen.getByText('Lando')).toBeTruthy();
    unmount();

    apiMocks.get.mockReset().mockResolvedValue(market({ hasLicense: false, auctions: [] }));
    const { container } = show();
    await waitFor(() => expect(apiMocks.get).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });
});
