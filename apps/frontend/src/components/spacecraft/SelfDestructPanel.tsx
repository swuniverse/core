import { useEffect, useRef, useState } from 'react';
import type { SpacecraftSelfDestructResultDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { ShipSymbol } from './ShipSymbol';
import { useToastSetter } from '../Toast';
import { t } from '../../lib/i18n';

interface Props {
  shipId: number;
  destroyed: boolean;
  open: boolean;
  onClose: () => void;
  onDestroyed: () => void;
}

/** STU `selfdestruct.twig`: type the shown code to confirm. */
export function SelfDestructPanel({
  shipId,
  destroyed,
  open,
  onClose,
  onDestroyed,
}: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState('');
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCode(null);
    setTypedCode('');
    setError(null);
    if (!open || destroyed) return;
    let alive = true;
    api
      .get<{ code: string }>(`/spacecraft/${shipId}/self-destruct`)
      .then((result) => alive && setCode(result.code))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : t('Selbstzerstörungscode nicht verfügbar')),
      );
    return () => {
      alive = false;
    };
  }, [shipId, open, destroyed, setError]);

  useEffect(() => {
    if (open) dialogRef.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, [open, code]);

  async function execute() {
    setPending(true);
    setError(null);
    try {
      await api.post<SpacecraftSelfDestructResultDto>(
        `/spacecraft/${shipId}/self-destruct`,
        { code: typedCode },
      );
      onClose();
      onDestroyed();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : t('Selbstzerstörung fehlgeschlagen'),
      );
    } finally {
      setPending(false);
    }
  }

  if (destroyed || !open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Selbstzerstörung bestätigen')}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <section className="w-full max-w-md space-y-3 rounded border border-red-700 bg-swu-bg p-4 shadow-xl">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-red-300">
          <ShipSymbol kind="self-destruct" className="size-4" />
          {t('Selbstzerstörung')}
        </h2>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && typedCode.trim()) void execute();
          }}
        >
          <p className="text-xs text-red-200">
            {t('Die Zerstörung ist sofort und kann nicht abgebrochen werden.')}
          </p>
          <label className="block text-xs text-swu-muted">
            {t('Tippe folgenden Code in das Feld um die Selbstzerstörung zu bestätigen.')}
            <span className="mt-1 flex items-center gap-2">
              <span data-testid="self-destruct-code" className="font-bold text-red-400">
                {code ?? '…'}
              </span>
              <input
                value={typedCode}
                size={8}
                onChange={(event) => setTypedCode(event.target.value)}
                className="w-24 rounded border border-red-700 bg-swu-bg px-2 py-1 text-swu-primary"
              />
            </span>
          </label>
          <button
            type="submit"
            disabled={pending || !code || !typedCode.trim()}
            className="rounded bg-red-700 px-2 py-1 text-xs font-bold text-white disabled:opacity-40"
          >
            {pending ? t('Zerstörung läuft…') : t('Bestätigen')}
          </button>
          <div>
            <button
              type="button"
              disabled={pending}
              onClick={onClose}
              className="text-xs text-swu-muted hover:text-swu-primary"
            >
              {t('Schließen')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
