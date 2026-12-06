import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { TradePrisonerOffers } from './TradePrisonerOffers';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));
vi.mock('../../lib/assets', () => ({ commodityImage: (id: number) => `/commodity-${id}.png` }));

const offer = (overrides = {}) => ({
  tradePostId: 3, tradePostName: 'Versorgungsposten Besh', recipient: 'FACTION', recipientName: 'Galaktisches Imperium',
  rewardLabel: '1000 Ansehen', hasLicense: true, inAccount: 1, ...overrides,
});
const huttOffer = offer({ tradePostId: 5, tradePostName: 'The Roost', recipient: 'HUTT', recipientName: 'Hutten-Kartell', rewardLabel: '100 Credits' });

describe('TradePrisonerOffers', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue({ offers: [offer(), huttOffer] });
    apiMocks.post.mockReset();
  });

  it('shows the supply post offer on the faction side only', async () => {
    render(<TradePrisonerOffers foreign={false} />);
    expect(await screen.findByText(/zahlt für 1 Gefangenen 1000 Ansehen/)).toBeInTheDocument();
    expect(screen.queryByText(/100 Credits/)).not.toBeInTheDocument();
  });

  it('shows the Hutt offer on the Hutt side only', async () => {
    render(<TradePrisonerOffers foreign />);
    expect(await screen.findByText(/zahlt für 1 Gefangenen 100 Credits/)).toBeInTheDocument();
    expect(screen.queryByText(/1000 Ansehen/)).not.toBeInTheDocument();
  });

  it('renders nothing without an offer', async () => {
    apiMocks.get.mockResolvedValue({ offers: [] });
    const { container } = render(<TradePrisonerOffers foreign />);
    await waitFor(() => expect(apiMocks.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('hands the prisoner over and reloads', async () => {
    apiMocks.post.mockResolvedValue({ message: 'Gefangener wurde an das Imperium übergeben.' });
    render(<TradePrisonerOffers foreign={false} />);
    apiMocks.get.mockResolvedValue({ offers: [] });
    fireEvent.click(await screen.findByRole('button', { name: /übergeben/i }));
    expect(await screen.findByText('Gefangener wurde an das Imperium übergeben.')).toBeInTheDocument();
    expect(apiMocks.post).toHaveBeenCalledWith('/trade/prisoner-offers/3/redeem', {});
  });

  it('disables the button while no prisoner is in the account', async () => {
    apiMocks.get.mockResolvedValue({ offers: [offer({ inAccount: 0 })] });
    render(<TradePrisonerOffers foreign={false} />);
    expect(await screen.findByRole('button', { name: /übergeben/i })).toBeDisabled();
    expect(screen.getByText(/zuerst in dein Warenkonto/)).toBeInTheDocument();
  });
});
