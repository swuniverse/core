import { render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { TradeFactionShop } from './TradeFactionShop';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const ship = (shipClassKey: string, shipClassName: string, category: string, price: number, available: boolean) => ({
  shipClassKey, shipClassName, category, price, available, delivery: 'SHIP' as 'SHIP' | 'HULL', buildplanName: `Standard ${shipClassName}`, buildplan: null,
});
const shop = {
  prestige: 20000,
  posts: [
    {
      tradePostId: 1, tradePostName: 'Versorgungsstelle', factionName: 'Rebellenallianz', foreign: false, hasLicense: true,
      ships: [
        ship('REBEL_FIGHTER_X_WING', 'X-Wing', 'Jäger', 280, true),
        ship('REBEL_FRIGATE_CR90', 'CR90 Fregatte', 'Fregatte', 1600, false),
        ship('REBEL_CRUISER_MC80', 'MC80 Sternkreuzer', 'Kreuzer', 8000, false),
      ],
    },
  ],
};

describe('TradeFactionShop', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue(shop);
    apiMocks.post.mockReset();
  });

  it('lists the bigger classes like any other offer, with a greyed buy button that cannot be used', async () => {
    render(<TradeFactionShop />);

    const frigate = (await screen.findByText('CR90 Fregatte')).closest('tr') as HTMLElement;
    const cruiser = screen.getByText('MC80 Sternkreuzer').closest('tr') as HTMLElement;
    const fighter = screen.getByText('X-Wing').closest('tr') as HTMLElement;
    expect(frigate.textContent).toContain('1.600 Ansehen');
    expect(cruiser.textContent).toContain('8.000 Ansehen');

    expect((within(fighter).getByRole('button', { name: 'Kaufen' }) as HTMLButtonElement).disabled).toBe(false);
    for (const row of [frigate, cruiser]) {
      const button = within(row).getByRole('button', { name: 'Kaufen' }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('Noch nicht erhältlich');
      expect(button.className).toContain('text-swu-muted');
    }
    expect(screen.getByText('Fregatten')).toBeTruthy();
    expect(screen.getByText('Kreuzer', { selector: 'td.font-bold' })).toBeTruthy();
  });

  it('says when a fighter comes as a hull for the goods account', async () => {
    apiMocks.get.mockResolvedValue({
      ...shop,
      posts: [{ ...shop.posts[0], ships: [{ ...ship('EMPIRE_FIGHTER_TIE_LN', 'TIE', 'Jäger', 110, true), delivery: 'HULL' }, shop.posts[0].ships[0]] }],
    });
    render(<TradeFactionShop />);
    expect((await screen.findByText('TIE')).closest('tr')?.textContent).toContain('Rumpf ins Warenkonto');
    expect(screen.getByText('X-Wing').closest('tr')?.textContent).not.toContain('Rumpf ins Warenkonto');
  });
});
