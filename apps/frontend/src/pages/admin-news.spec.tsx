import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminNewsPage } from './admin-news';
import type * as ApiModule from '../services/api';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

const existing = {
  id: 7,
  title: 'Wartung',
  text: 'Heute [b]20 Uhr[/b]',
  links: ['https://a.example'],
  isChangelog: true,
  authorName: 'admin',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

function renderPage() {
  return render(<MemoryRouter><AdminNewsPage /></MemoryRouter>);
}

describe('AdminNewsPage', () => {
  beforeEach(() => {
    apiMocks.get.mockResolvedValue([existing]);
    apiMocks.post.mockResolvedValue({});
    apiMocks.patch.mockResolvedValue({});
    apiMocks.delete.mockResolvedValue(undefined);
  });

  it('publishes a new news entry with trimmed links', async () => {
    renderPage();
    await screen.findByText('Wartung');
    const form = screen.getByRole('region', { name: 'News erstellen' });
    fireEvent.change(within(form).getByLabelText('Titel'), { target: { value: 'Update' } });
    fireEvent.change(within(form).getByLabelText('Text mit BBCode'), { target: { value: 'Neu' } });
    fireEvent.change(within(form).getByLabelText('Links (einer pro Zeile)'), { target: { value: 'https://b.example\n\n' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/news', { title: 'Update', text: 'Neu', links: ['https://b.example'], isChangelog: false }),
    );
    expect(await screen.findByText('News veröffentlicht.')).toBeTruthy();
  });

  it('loads an existing entry into the form and saves the edit', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Wartung bearbeiten' }));
    const form = screen.getByRole('region', { name: 'News bearbeiten' });
    expect((within(form).getByLabelText('Text mit BBCode') as HTMLTextAreaElement).value).toBe('Heute [b]20 Uhr[/b]');
    expect(within(form).getByText('20 Uhr').tagName).toBe('STRONG');
    fireEvent.change(within(form).getByLabelText('Titel'), { target: { value: 'Wartung verschoben' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/news/7', {
        title: 'Wartung verschoben',
        text: 'Heute [b]20 Uhr[/b]',
        links: ['https://a.example'],
        isChangelog: true,
      }),
    );
    expect(await screen.findByRole('region', { name: 'News erstellen' })).toBeTruthy();
  });

  it('deletes an entry only after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPage();
    const deleteButton = await screen.findByRole('button', { name: 'Wartung löschen' });
    fireEvent.click(deleteButton);
    expect(apiMocks.delete).not.toHaveBeenCalled();
    fireEvent.click(deleteButton);
    await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/news/7'));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Noch keine News vorhanden.')).toBeTruthy();
  });
});
