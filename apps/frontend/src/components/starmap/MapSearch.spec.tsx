import { fireEvent, render, screen } from '@testing-library/react';
import type { StarmapGalaxyFieldDto } from '@swuniverse/shared';
import { MapSearch } from './MapSearch';

let account = 10;
vi.mock('../../stores/auth.store', () => ({
  useAuthStore: (select: (state: { user: { id: number } }) => number) =>
    select({ user: { id: account } }),
}));

it('isolates favorites by account and layer and drops unavailable fields from the results', () => {
  const field = {
    id: 42,
    cx: 5,
    cy: 7,
    starSystem: { name: 'Sirius' },
  } as StarmapGalaxyFieldDto;
  const props = {
    layerId: 1,
    selected: field,
    fields: [field],
    onChoose: vi.fn(),
  };
  const view = render(<MapSearch {...props} />);
  fireEvent.click(screen.getByLabelText('Favorit'));
  fireEvent.focus(screen.getByLabelText('Kartensuche'));
  expect(screen.getByText('Sirius')).toBeTruthy();
  view.rerender(<MapSearch {...props} fields={[]} selected={null} />);
  expect(screen.queryByText('Sirius')).toBeNull();
  view.rerender(<MapSearch {...props} layerId={2} />);
  expect(screen.getByLabelText('Favorit').getAttribute('aria-pressed')).toBe(
    'false',
  );
  account = 11;
  view.rerender(<MapSearch {...props} />);
  expect(screen.getByLabelText('Favorit').getAttribute('aria-pressed')).toBe(
    'false',
  );
  localStorage.removeItem('swu-map-stars:10:1');
});
