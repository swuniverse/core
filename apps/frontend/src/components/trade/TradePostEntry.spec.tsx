import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { TradePostEntry } from './TradePostEntry';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

function renderEntry() {
  return render(
    <MemoryRouter>
      <TradePostEntry shipId={77} />
    </MemoryRouter>,
  );
}

describe('TradePostEntry', () => {
  beforeEach(() => apiMocks.get.mockReset());

  it('opens the trade menu of the docked post', async () => {
    apiMocks.get.mockImplementation(async (url: string) =>
      url === '/trade/spacecraft/77/post'
        ? { tradePostId: 1, tradePostName: 'Mos Eisley' }
        : { tradePostId: 1, tradePostName: 'Mos Eisley', reason: 'Die Tarnung ist aktiv' },
    );
    renderEntry();

    const open = await screen.findByRole('button', { name: 'Handelstransferfenster öffnen' });
    expect(open.querySelector('img')?.getAttribute('src')).toBe('/assets/buttons/menu_trade0.png');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(open);

    expect(await screen.findByRole('dialog', { name: 'Handelsmenü · Mos Eisley' })).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/77/trade/1');
  });

  it('renders nothing without a trade post at the ship', async () => {
    apiMocks.get.mockResolvedValue(null);
    const { container } = renderEntry();

    await vi.waitFor(() => expect(apiMocks.get).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
