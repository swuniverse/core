import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import { NewsPage } from './news';
import { api } from '../services/api';

vi.mock('../services/api', () => ({ api: { get: vi.fn() } }));

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/news/:id" element={<NewsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('NewsPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders the requested changelog news', async () => {
    vi.mocked(api.get).mockResolvedValue({
      id: 9,
      title: 'Version 1.4',
      renderedText: '<strong>Neu</strong>',
      links: ['https://example.com'],
      isChangelog: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    renderAt('/news/9');

    expect(await screen.findByRole('heading', { name: 'Version 1.4' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/news/9');
    expect(screen.getByText('CHANGELOG')).toBeTruthy();
    expect(screen.getByText('Neu', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'https://example.com' })).toBeTruthy();
  });

  it('reports unknown news', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('404'));
    renderAt('/news/404');
    expect(await screen.findByText('Diese News gibt es nicht.')).toBeTruthy();
  });
});
