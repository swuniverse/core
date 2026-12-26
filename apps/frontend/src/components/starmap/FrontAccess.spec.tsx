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

describe('when the check fails', () => {
  beforeEach(() => {
    post.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  const Status = () => <span>{useFrontAccess() ? 'open' : 'locked'}</span>;
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('retries, tells the player from the second failure on and then unlocks', async () => {
    post
      .mockRejectedValueOnce(new Error('tick'))
      .mockRejectedValueOnce(new Error('tick'))
      .mockResolvedValue({ unlocked: true });
    render(<FrontAccessProvider ready><Status /></FrontAccessProvider>);
    await wait(0);
    expect(screen.queryByRole('status')).toBeNull();
    await wait(10_000);
    expect(screen.getByRole('status').textContent).toContain('Neuer Versuch');
    await wait(10_000);
    expect(screen.getByText('open')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    await wait(60_000);
    expect(post).toHaveBeenCalledTimes(3);
  });

  it('keeps the unlocked state through a later failure', async () => {
    post.mockResolvedValueOnce({ unlocked: true }).mockRejectedValue(new Error('tick'));
    render(<FrontAccessProvider ready><Status /></FrontAccessProvider>);
    await wait(0);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(0);
    expect(post).toHaveBeenCalledTimes(2);
    expect(screen.getByText('open')).toBeTruthy();
  });
});
