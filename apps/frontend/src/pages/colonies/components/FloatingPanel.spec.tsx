import { act, fireEvent, render, screen } from '@testing-library/react';
import { FloatingPanel } from './FloatingPanel';

const viewport = (width: number, height = 900) => {
  window.innerWidth = width;
  window.innerHeight = height;
  window.dispatchEvent(new Event('resize'));
};

beforeEach(() => {
  viewport(1440);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(420);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const position = { x: 1004, y: 80 };

function panel(onClose = vi.fn()) {
  return render(
    <FloatingPanel
      title="Fabrik"
      summary="Bauzeit 15m"
      onClose={onClose}
      initialPosition={position}
    >
      <label>
        <input type="checkbox" />
        Nach Fertigstellung deaktivieren
      </label>
    </FloatingPanel>,
  );
}

it('moves by keyboard, clamps on resize, and keeps position when the building changes', () => {
  const { rerender } = panel();
  const dialog = screen.getByRole('dialog');
  const handle = screen.getByRole('button', { name: /verschieben/ });
  fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
  expect(dialog.style.left).toBe('940px');
  rerender(
    <FloatingPanel
      title="Solarzellen"
      summary="Bauzeit 1m"
      onClose={vi.fn()}
      initialPosition={position}
    >
      Andere Details
    </FloatingPanel>,
  );
  expect(dialog.style.left).toBe('940px');
  act(() => viewport(800, 600));
  expect(dialog.style.left).toBe('364px');
  expect(dialog.style.top).toBe('80px');
  for (let i = 0; i < 10; i++)
    fireEvent.keyDown(screen.getByRole('button', { name: /verschieben/ }), {
      key: 'ArrowUp',
    });
  expect(dialog.style.top).toBe('16px');
});

it('drags only by its handle and stops on pointer cancellation', () => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  const capture = vi.fn();
  HTMLElement.prototype.setPointerCapture = capture;
  panel();
  const handle = screen.getByRole('button', { name: /verschieben/ });
  const dialog = screen.getByRole('dialog');
  fireEvent.pointerDown(handle, { button: 0, clientX: 1020, clientY: 100 });
  fireEvent.pointerMove(handle, { clientX: 820, clientY: 200 });
  expect(capture).toHaveBeenCalled();
  expect(dialog.style.left).toBe('804px');
  expect(dialog.style.top).toBe('180px');
  fireEvent.pointerCancel(handle);
  fireEvent.pointerMove(handle, { clientX: 400, clientY: 400 });
  expect(dialog.style.left).toBe('804px');
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
});

it('docks on mobile and collapses without losing its title, duration, or form state', () => {
  viewport(390);
  panel();
  const dialog = screen.getByRole('dialog');
  expect(dialog.style.bottom).toBe('0px');
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Einklappen' }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Fabrik' })).toBeTruthy();
  expect(screen.getByText('Bauzeit 15m')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Details öffnen' }));
  expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(true);
  expect(dialog.previousElementSibling?.getAttribute('style')).toContain(
    'height: 400px',
  );
});

it('closes on Escape or the close button and returns focus to the selection', () => {
  const trigger = document.createElement('button');
  document.body.appendChild(trigger);
  trigger.focus();
  const onClose = vi.fn();
  const { unmount } = panel(onClose);
  screen.getByRole('button', { name: /verschieben/ }).focus();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledOnce();
  fireEvent.click(
    screen.getByRole('button', { name: 'Gebäudeauswahl schließen' }),
  );
  expect(onClose).toHaveBeenCalledTimes(2);
  unmount();
  expect(document.activeElement).toBe(trigger);
  trigger.remove();
});

it('lets a foreground dialog handle Escape without clearing the building selection', () => {
  const onClose = vi.fn();
  panel(onClose);
  const modal = document.createElement('div');
  modal.setAttribute('role', 'dialog');
  document.body.appendChild(modal);
  fireEvent.keyDown(modal, { key: 'Escape' });
  expect(onClose).not.toHaveBeenCalled();
  modal.remove();
});

it('opens near the selection on an ultrawide screen and clamps selections near screen edges', () => {
  viewport(3440, 1000);
  const { rerender } = render(
    <FloatingPanel
      title="Fabrik"
      summary="Bauzeit 15m"
      onClose={vi.fn()}
      initialPosition={{ x: 862, y: 362 }}
    >
      Details
    </FloatingPanel>,
  );
  const dialog = screen.getByRole('dialog');
  expect(dialog.style.left).toBe('862px');
  expect(dialog.style.top).toBe('362px');
  rerender(
    <FloatingPanel
      title="Solarzellen"
      summary="Bauzeit 1m"
      onClose={vi.fn()}
      initialPosition={{ x: 3430, y: 990 }}
    >
      Neue Details
    </FloatingPanel>,
  );
  expect(dialog.style.left).toBe('3004px');
  expect(dialog.style.top).toBe('584px');
});
