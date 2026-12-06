import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '../../stores/auth.store';
import { AdminLayout } from './AdminLayout';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="scripts" element={<p>Skripte-Inhalt</p>} />
          <Route path="wormholes" element={<p>Wurmloch-Inhalt</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AdminLayout', () => {
  it('shows all groups to admins and marks the open tool', () => {
    useAuthStore.setState({ user: { isAdmin: true } as never });
    renderAt('/admin/scripts');
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    for (const group of ['Spieler', 'Nachrichten', 'Karte', 'Ticks', 'Skripte']) {
      expect(within(nav).getAllByText(group).length).toBeGreaterThan(0);
    }
    expect(within(nav).getByRole('link', { name: 'Skripte' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Übersicht' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByText('Skripte-Inhalt')).toBeTruthy();
  });

  it('shows map editors only the map tools', () => {
    useAuthStore.setState({ user: { isAdmin: false, permissions: ['MAP_EDITOR'] } as never });
    renderAt('/admin/wormholes');
    const links = within(screen.getByRole('navigation', { name: 'Admin' })).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Karteneditor Vollkarte', 'Wurmlochkontrolle']);
  });
});
