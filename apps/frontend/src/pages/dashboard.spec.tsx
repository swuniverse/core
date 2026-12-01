import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DashboardPage } from './dashboard';

const apiGet = vi.hoisted(() => vi.fn());

vi.mock('../services/api', () => ({ api: { get: apiGet } }));
vi.mock('../hooks/use-socket', () => ({ useSocket: () => undefined }));

describe('DashboardPage', () => {
  it('shows no profile visitor box and does not load visitors, like STU (sh-AUD-04)', async () => {
    apiGet.mockImplementation((path: string) =>
      ['/colonies', '/research'].includes(path)
        ? Promise.resolve([])
        : Promise.reject(new Error('not needed')),
    );

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Maindesk')).toBeTruthy();
    expect(screen.queryByText('Profilbesucher')).toBeNull();
    expect(apiGet).not.toHaveBeenCalledWith('/dashboard/profile-visitors');
  });
});
