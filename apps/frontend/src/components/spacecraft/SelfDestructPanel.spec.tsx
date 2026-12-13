import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SelfDestructPanel } from './SelfDestructPanel';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

describe('SelfDestructPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue({ code: '5b0e56' });
    apiMocks.post.mockReset();
  });

  it('shows the STU code and sends the typed code', async () => {
    const onDestroyed = vi.fn();
    apiMocks.post.mockResolvedValue({
      spacecraftId: 2,
      status: 'DESTROYED',
      alreadyDestroyed: false,
    });
    render(
      <SelfDestructPanel
        shipId={2}
        destroyed={false}
        open
        onClose={vi.fn()}
        onDestroyed={onDestroyed}
      />,
    );
    expect(await screen.findByText('5b0e56')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/self-destruct');
    const submit = screen.getByRole('button', { name: 'Bestätigen' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '5b0e56' } });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/self-destruct', {
        code: '5b0e56',
      }),
    );
    expect(onDestroyed).toHaveBeenCalled();
  });

  it('keeps the dialog open when the server rejects the code', async () => {
    const onDestroyed = vi.fn();
    apiMocks.post.mockRejectedValue(new Error('Der Selbstzerstörungscode war fehlerhaft'));
    render(
      <SelfDestructPanel shipId={2} destroyed={false} open onClose={vi.fn()} onDestroyed={onDestroyed} />,
    );
    await screen.findByText('5b0e56');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'falsch' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalled());
    expect(onDestroyed).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes via its provided callback', () => {
    const onClose = vi.fn();
    render(
      <SelfDestructPanel
        shipId={2}
        destroyed={false}
        open
        onClose={onClose}
        onDestroyed={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(onClose).toHaveBeenCalled();
  });
});
