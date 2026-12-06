import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { TickRunDto } from '@swuniverse/shared';
import { api } from '../services/api';
import { AdminTicksPage } from './admin-ticks';

vi.mock('../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));

const run: TickRunDto = {
  type: 'MAIN',
  tickNumber: 42,
  scheduledFor: '2026-10-27T12:00:00.000Z',
  startedAt: '2026-10-27T12:00:01.000Z',
  completedAt: '2026-10-27T12:00:04.000Z',
  durationMs: 3000,
  status: 'COMPLETED',
  error: null,
};

describe('AdminTicksPage', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue([run]);
    vi.mocked(api.post).mockResolvedValue({ status: 'COMPLETED' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('shows runs and triggers a confirmed job', async () => {
    render(<MemoryRouter><AdminTicksPage /></MemoryRouter>);

    expect(await screen.findByText('Haupttick')).toBeTruthy();
    expect(screen.getByText('3,0 s')).toBeTruthy();

    // The timed hyperspace jump and its arrival job are gone (sc-WP-NAV-3b).
    expect(screen.queryByRole('button', { name: /Warp/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Haupttick starten' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/admin/ticks/MAIN/run', {}),
    );
    expect(window.confirm).toHaveBeenCalled();
  });

  it('runs single colony and spacecraft ticks and shows the result', async () => {
    vi.mocked(api.post).mockResolvedValue({ message: 'Kolonie-Tick für Hoth (12) ausgeführt' });
    render(<MemoryRouter><AdminTicksPage /></MemoryRouter>);
    const section = await screen.findByRole('region', { name: 'Einzel-Ticks' });
    const colonyButton = within(section).getByRole('button', { name: 'Kolonie-Tick starten' }) as HTMLButtonElement;
    expect(colonyButton.disabled).toBe(true);

    fireEvent.change(within(section).getByRole('spinbutton', { name: 'Kolonie-ID' }), { target: { value: '12' } });
    fireEvent.click(colonyButton);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/ticks/colony/12/run', {}));
    expect(await screen.findByText('Kolonie-Tick für Hoth (12) ausgeführt')).toBeTruthy();

    fireEvent.change(within(section).getByRole('spinbutton', { name: 'Spacecraft-ID' }), { target: { value: '7' } });
    fireEvent.click(within(section).getByRole('button', { name: 'Schiffstick starten' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/ticks/spacecraft/7/run', {}));
  });
});
