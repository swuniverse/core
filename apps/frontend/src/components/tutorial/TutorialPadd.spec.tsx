import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TutorialViewDto } from '@swuniverse/shared';
import { TutorialPadd } from './TutorialPadd';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

function dto(overrides: Partial<TutorialViewDto> = {}): TutorialViewDto {
  return {
    version: 1,
    view: 'maindesk',
    currentStepId: 'one',
    steps: [
      { id: 'one', title: 'Erster Schritt', text: '[b]Willkommen[/b]', targets: ['menu'] },
      { id: 'two', title: 'Zweiter Schritt', text: 'Weiter', waitFor: 'done' },
    ],
    ...overrides,
  };
}

describe('TutorialPadd', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockResolvedValue(dto());
    apiMocks.post.mockReset().mockResolvedValue({});
    document.body.innerHTML = '<button data-tutorial="menu">Ziel</button>';
  });

  it('renders BBCode, progress, navigation and the accessible exact close menu', async () => {
    render(<TutorialPadd view="maindesk" />);
    expect(await screen.findByRole('heading', { name: 'Erster Schritt' })).toBeTruthy();
    expect(screen.getByText('Willkommen').tagName).toBe('STRONG');
    expect(screen.getByText('Schritt 1/2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zurück' }).hasAttribute('disabled')).toBe(true);
    await waitFor(() => expect(document.querySelector('[data-tutorial="menu"]')?.classList.contains('tutorial-target')).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'Tutorial schließen' }));
    expect(screen.getByRole('menuitem', { name: 'Später' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Tutorial dieser Seite beenden' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Alle Tutorials abschalten' })).toBeTruthy();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Später' }));
    expect(screen.queryByRole('heading', { name: 'Erster Schritt' })).toBeNull();
    expect(document.querySelector('[data-tutorial="menu"]')?.classList.contains('tutorial-target')).toBe(false);
  });

  it('keeps the own text of a step without target and highlights the target once it appears', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    apiMocks.get.mockResolvedValue(dto({
      currentStepId: 'late',
      steps: [
        { id: 'first', title: 'Anfang', text: 'Start' },
        { id: 'late', title: 'Baumenü', text: 'Öffne es', targets: ['late-target'] },
      ],
    }));
    render(<TutorialPadd view="maindesk" />);
    expect(await screen.findByRole('heading', { name: 'Baumenü' })).toBeTruthy();
    const hint = /Dieser Bereich ist gerade nicht zu sehen/;
    expect(screen.queryByText(hint)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1600));
    expect(screen.getByText(hint)).toBeTruthy();

    const target = document.createElement('div');
    target.dataset.tutorial = 'late-target';
    await act(async () => {
      document.body.append(target);
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(target.classList.contains('tutorial-target')).toBe(true);
    expect(screen.queryByText(hint)).toBeNull();
    vi.useRealTimers();
  });

  it('ignores the hidden one of two layouts and notices when it is shown', async () => {
    document.body.innerHTML = '<i data-tutorial="menu" class="hidden"></i><b data-tutorial="menu"></b>';
    const [hidden, shown] = Array.from(document.querySelectorAll<HTMLElement>('[data-tutorial]'));
    hidden.checkVisibility = () => !hidden.classList.contains('hidden');
    render(<TutorialPadd view="maindesk" />);
    await waitFor(() => expect(shown.classList.contains('tutorial-target')).toBe(true));
    expect(hidden.classList.contains('tutorial-target')).toBe(false);

    hidden.classList.remove('hidden');
    await waitFor(() => expect(hidden.classList.contains('tutorial-target')).toBe(true));
  });

  it('lets the player skip a step that waits for an action', async () => {
    apiMocks.get.mockResolvedValue(dto({
      currentStepId: 'wait',
      steps: [
        { id: 'wait', title: 'Warten', text: 'Aktion', waitFor: 'done' },
        { id: 'end', title: 'Ende', text: 'Fertig' },
      ],
    }));
    render(<TutorialPadd view="maindesk" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Überspringen' }));
    expect(await screen.findByRole('heading', { name: 'Ende' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fertig' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/tutorial/maindesk/finish', {}));
  });

  it('persists navigation and close commands', async () => {
    render(<TutorialPadd view="maindesk" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Weiter' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/tutorial/maindesk/step', { stepId: 'two' }));

    fireEvent.click(screen.getByRole('button', { name: 'Tutorial schließen' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Tutorial dieser Seite beenden' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/tutorial/maindesk/finish', {}));
  });
});
