import { configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// findBy*/waitFor default to 1 s; the full parallel suite starves slow renders past that.
configure({ asyncUtilTimeout: 5000 });

// Components report through toasts; outside a ToastProvider the test DOM gets the
// same role="alert"/"status" nodes so specs assert on what the player reads.
vi.mock('./components/Toast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/Toast')>();
  const show = (role: 'alert' | 'status') => (message: string) => {
    const node = document.createElement('div');
    node.setAttribute('role', role);
    node.setAttribute('data-toast', '');
    node.textContent = message;
    document.body.appendChild(node);
  };
  const toast = { error: show('alert'), warning: show('status'), info: show('status') };
  // Stable like the real hook, so effects that list the setter do not rerun.
  const setters = Object.fromEntries(
    Object.entries(toast).map(([severity, notify]) => [
      severity,
      (message: string | null | undefined) => {
        if (message) notify(message);
      },
    ]),
  ) as Record<keyof typeof toast, (message: string | null | undefined) => void>;
  return {
    ...actual,
    useToast: () => toast,
    useToastSetter: (severity: keyof typeof toast) => setters[severity],
  };
});

afterEach(() => {
  document.querySelectorAll('[data-toast]').forEach((node) => node.remove());
});
