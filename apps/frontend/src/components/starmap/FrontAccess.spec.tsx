import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { FrontAccessProvider, FrontGate, useFrontAccess } from './FrontAccess';
const post = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ api: { post } }));
it.each([false, true])(
  'checks access before rendering a direct link (%s)',
  async (unlocked) => {
    post.mockResolvedValueOnce({ unlocked });
    render(
      <MemoryRouter initialEntries={['/missions?system=226']}>
        <FrontAccessProvider ready>
          <Routes>
            <Route path="/missions" element={<FrontGate>Aufträge</FrontGate>} />
            <Route path="/" element={<div>Maindesk</div>} />
          </Routes>
        </FrontAccessProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Aufträge')).toBeNull();
    expect(
      await screen.findByText(unlocked ? 'Aufträge' : 'Maindesk'),
    ).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/front-missions/access', {});
  },
);

it('ignores a late response from the previous account', async () => {
  let finish!: (value: unknown) => void;
  post
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ unlocked: false });
  function Status() {
    return <span>{useFrontAccess() ? 'open' : 'locked'}</span>;
  }
  const view = (id: number) => (
    <FrontAccessProvider key={id} ready>
      <Status />
    </FrontAccessProvider>
  );
  const { rerender } = render(view(1));
  rerender(view(2));
  await act(async () => finish({ unlocked: true }));
  expect(screen.getByText('locked')).toBeTruthy();
});
