import { fireEvent, render, screen } from '@testing-library/react';
import type { StarmapGalaxyFieldDto } from '@swuniverse/shared';
import { MapFavorites } from './MapFavorites';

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
  const view = render(<MapFavorites {...props} />);
  fireEvent.click(screen.getByLabelText('Favorit'));
  fireEvent.change(screen.getByLabelText('Favoriten'), {
    target: { value: '42' },
  });
  expect(props.onChoose).toHaveBeenCalledWith(field);
  expect(screen.getByText(/Sirius/)).toBeTruthy();
  view.rerender(<MapFavorites {...props} fields={[]} selected={null} />);
  expect(screen.queryByText(/Sirius/)).toBeNull();
  view.rerender(<MapFavorites {...props} layerId={2} />);
  expect(screen.getByLabelText('Favorit').getAttribute('aria-pressed')).toBe(
    'false',
  );
  account = 11;
  view.rerender(<MapFavorites {...props} />);
  expect(screen.getByLabelText('Favorit').getAttribute('aria-pressed')).toBe(
    'false',
  );
  localStorage.removeItem('swu-map-stars:10:1');
});
