import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { ShoutboxBox } from './ShoutboxBox';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const shoutbox = (networkId: number, networkName: string, messages: string[]) => ({
  networkId,
  networkName,
  entries: messages.map((message, index) => ({ id: index + 1, userId: 7, username: 'Han', message, createdAt: '2026-11-13T12:00:00.000Z' })),
});

function renderBox() {
  return render(<MemoryRouter><ShoutboxBox networkId={1} /></MemoryRouter>);
}

describe('ShoutboxBox', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.get.mockImplementation(async (url: string) => {
      if (url === '/trade/networks/1/shoutbox') return shoutbox(1, 'Imperiales Versorgungsnetz', ['Suche Durastahl']);
      throw new Error(`unexpected ${url}`);
    });
  });

  it('shows the shoutbox of the network with time, player link and text', async () => {
    renderBox();

    const imperial = await screen.findByRole('region', { name: 'Shoutbox Imperiales Versorgungsnetz' });
    expect(within(imperial).getByText('Suche Durastahl')).toBeTruthy();
    expect(within(imperial).getByRole('link', { name: 'Han' }).getAttribute('href')).toBe('/players/7');
  });

  it('sends a message and shows the refreshed list', async () => {
    apiMocks.post.mockResolvedValue(shoutbox(1, 'Imperiales Versorgungsnetz', ['Verkaufe Tibanna', 'Suche Durastahl']));
    renderBox();
    const imperial = await screen.findByRole('region', { name: 'Shoutbox Imperiales Versorgungsnetz' });

    const input = within(imperial).getByRole('textbox', { name: 'Nachricht' });
    expect(input.getAttribute('maxLength')).toBe('200');
    fireEvent.change(input, { target: { value: 'Verkaufe Tibanna' } });
    fireEvent.click(within(imperial).getByRole('button', { name: 'Senden' }));

    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/trade/networks/1/shoutbox', { message: 'Verkaufe Tibanna' }));
    expect(await within(imperial).findByText('Verkaufe Tibanna')).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('shows server errors at the box', async () => {
    apiMocks.post.mockRejectedValue(new Error('Du schreibst zu schnell. Bitte warte einen Moment'));
    renderBox();
    const imperial = await screen.findByRole('region', { name: 'Shoutbox Imperiales Versorgungsnetz' });

    fireEvent.change(within(imperial).getByRole('textbox', { name: 'Nachricht' }), { target: { value: 'Noch einmal' } });
    fireEvent.click(within(imperial).getByRole('button', { name: 'Senden' }));

    expect((await within(imperial).findByRole('alert')).textContent).toBe('Du schreibst zu schnell. Bitte warte einen Moment');
  });
});
