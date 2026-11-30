import { BbCodeText } from './BbCodeText';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

type Severity = 'error' | 'warning' | 'info';

interface Toast {
  id: number;
  message: string;
  severity: Severity;
}

interface ToastContextValue {
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast requires ToastProvider');
  return ctx;
}

/** Drop-in for a message `useState` setter: shows each non-empty message as a toast. */
export function useToastSetter(
  severity: Severity,
): (message: string | null | undefined) => void {
  const toast = useToast();
  return useCallback(
    (message: string | null | undefined) => {
      if (message) toast[severity](message);
    },
    [toast, severity],
  );
}

const MAX_VISIBLE = 3;
const AUTO_DISMISS_MS = 4000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(0);

  const add = useCallback((message: string, severity: Severity) => {
    const id = ++idRef.current;
    setToasts((prev) => [
      ...prev.slice(-(MAX_VISIBLE - 1)),
      { id, message, severity },
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, AUTO_DISMISS_MS);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      error: (msg: string) => add(msg, 'error'),
      warning: (msg: string) => add(msg, 'warning'),
      info: (msg: string) => add(msg, 'info'),
    }),
    [add],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.severity === 'error' ? 'alert' : 'status'}
            onClick={() =>
              setToasts((prev) => prev.filter((x) => x.id !== t.id))
            }
            className={`pointer-events-auto cursor-pointer whitespace-pre-line rounded border px-4 py-2 text-xs max-w-sm shadow-lg animate-slide-in-right ${
              t.severity === 'error'
                ? 'bg-red-900/90 border-red-500/60 text-red-200'
                : t.severity === 'warning'
                  ? 'bg-yellow-900/90 border-yellow-500/60 text-yellow-200'
                  : 'bg-swu-surface/95 border-swu-accent/60 text-swu-accent'
            }`}
          >
            <BbCodeText text={t.message} as="span" inlineOnly />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
