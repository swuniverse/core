import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store';
import { StarmapAdminFullmapPage } from './starmap-admin-fullmap';

vi.mock('../stores/fullmap-editor.store', () => {
  const state = { loading: false, error: null, bootstrap: vi.fn(), systemViewId: null };
  return {
    useFullmapEditorStore: (select?: (s: typeof state) => unknown) => (select ? select(state) : state),
  };
});
vi.mock('../components/starmap-admin-fullmap/FullMapToolbar', () => ({ FullMapToolbar: () => null }));
vi.mock('../components/starmap-admin-fullmap/FullMapCanvas', () => ({ FullMapCanvas: () => null }));
vi.mock('../components/starmap-admin-fullmap/FullMapPanel', () => ({ FullMapPanel: () => null }));
vi.mock('../components/starmap-admin-fullmap/SystemViewDialog', () => ({ SystemViewDialog: () => null }));

describe('StarmapAdminFullmapPage', () => {
  it('renders the page header with breadcrumb and title', () => {
    useAuthStore.setState({ user: { id: 1, isAdmin: true } as never });
    render(<MemoryRouter><StarmapAdminFullmapPage /></MemoryRouter>);

    expect(screen.getByText('/ Admin / Karteneditor Vollkarte')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/admin');
    expect(document.title).toBe('Karteneditor Vollkarte · Star Wars Universe');
  });
});
