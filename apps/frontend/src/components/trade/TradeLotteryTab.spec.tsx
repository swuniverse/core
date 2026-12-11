import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { TradeLotteryTab } from './TradeLotteryTab';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const lottery = {
  hasLicense: true,
  notice: null,
  tradePostName: 'Hutten-Handelsposten',
  period: '2026.11',
  tickets: 1234,
  ownTickets: 12,
  jackpot: 988,
  aurodium: 40,
  winChancePercent: 1,
  history: [
    { period: '2026.10', tickets: 50 },
    { period: '2026.09', tickets: 1234 },
  ],
  lastDraw: { period: '2026.10', tickets: 50, jackpot: 40, ownTickets: 3, winner: { id: 7, username: 'Han' } },
};

describe('TradeLotteryTab', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue(lottery);
    apiMocks.post.mockReset();
  });

  it('shows the running period and the last draw', async () => {
    render(<TradeLotteryTab />);

    const running = await screen.findByRole('region', { name: 'Sabacc 2026.11' });
    expect(running.textContent).toContain('Gezogene Karten: 1.234');
    expect(running.textContent).toContain('Karten auf deiner Hand: 12');
    expect(running.textContent).toContain('Möglicher Jackpot: 988 Credits');
    expect(running.textContent).toContain('Credits am Hutten-Handelsposten: 40');
    const last = screen.getByRole('region', { name: 'Letzte Ziehung 2026.10' });
    expect(last.textContent).toContain('Gewinner: Han');
    expect(last.textContent).toContain('40 Credits aus 50 Karten');
    expect(last.textContent).toContain('Deine Karten: 3');
  });

  it('shows the own win chance and the past draws like STU', async () => {
    render(<TradeLotteryTab />);

    const running = await screen.findByRole('region', { name: 'Sabacc 2026.11' });
    expect(running.textContent).toContain('Aktuelle Gewinnchance: 1 %');
    const rows = within(screen.getByRole('region', { name: 'Vergangene Ziehungen' })).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual(['ZeitraumKarten im Spiel', '2026.1050', '2026.091.234']);
  });

  it('shows "-" without own tickets and no past draws table without draws', async () => {
    apiMocks.get.mockResolvedValue({ ...lottery, ownTickets: 0, winChancePercent: null, history: [] });
    render(<TradeLotteryTab />);

    expect((await screen.findByRole('region', { name: 'Sabacc 2026.11' })).textContent).toContain('Aktuelle Gewinnchance: -');
    expect(screen.queryByRole('region', { name: 'Vergangene Ziehungen' })).toBeNull();
  });

  it('buys tickets and reloads', async () => {
    apiMocks.post.mockResolvedValue({ message: '5 Sabacc-Karte(n) wurde gekauft' });
    render(<TradeLotteryTab />);

    const running = await screen.findByRole('region', { name: 'Sabacc 2026.11' });
    fireEvent.change(within(running).getByRole('spinbutton', { name: 'Anzahl Karten' }), { target: { value: '5' } });
    fireEvent.click(within(running).getByRole('button', { name: 'Karten kaufen' }));

    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/trade/lottery/tickets', { amount: 5 }));
    expect((await screen.findByRole('status')).textContent).toBe('5 Sabacc-Karte(n) wurde gekauft');
    expect(apiMocks.get).toHaveBeenCalledTimes(2);
  });

  it('explains that a Hutt Cartel license is needed', async () => {
    apiMocks.get.mockResolvedValue({ ...lottery, hasLicense: false, notice: 'Um Sabacc-Karten zu kaufen, wird eine Handelslizenz beim Hutten-Kartell benötigt' });
    render(<TradeLotteryTab />);

    expect(await screen.findByText(/wird eine Handelslizenz beim Hutten-Kartell benötigt/)).toBeTruthy();
  });
});
