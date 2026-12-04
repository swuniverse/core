import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminPage } from './admin';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

describe('AdminPage', () => {
  it('renders the page header with breadcrumb and title', async () => {
    apiMocks.get.mockResolvedValue({ status: 'ONLINE', message: '' });
    render(<MemoryRouter><AdminPage /></MemoryRouter>);

    expect(await screen.findByText('/ Admin')).toBeTruthy();
    expect(document.title).toBe('Admin · Star Wars Universe');
  });
});
