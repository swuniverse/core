import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BbCodeText } from './BbCodeText';

interface ActionResultProps {
  messages: string[];
  onClose: () => void;
  continueTo?: string;
  continueLabel?: string;
}

export function ActionResult({
  messages,
  onClose,
  continueTo,
  continueLabel = 'Weiter',
}: ActionResultProps) {
  // PO 2026-12-04: never hide lines (STU folds after 6); combat damage sits at the end.
  if (messages.length === 0) return null;

  return (
    <section className="border border-swu-border bg-black/30 text-xs">
      <header className="flex items-center justify-between border-b border-swu-border px-3 py-1.5">
        <h2 className="font-bold text-swu-primary">Meldung</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Meldung schließen"
          className="text-swu-muted hover:text-swu-accent"
        >
          ×
        </button>
      </header>
      <div className="space-y-1 px-3 py-2">
        {messages.map((message, index) => (
          <BbCodeText key={`${message}-${index}`} text={message} />
        ))}
        {continueTo && (
          <div>
            <Link className="text-swu-primary hover:text-swu-accent" to={continueTo}>
              {continueLabel}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

export function useActionResult() {
  const [messages, setMessages] = useState<string[]>([]);
  const { pathname } = useLocation();

  useEffect(() => setMessages([]), [pathname]);

  return {
    messages,
    show: useCallback((nextMessages: string[]) => setMessages(nextMessages), []),
    clear: useCallback(() => setMessages([]), []),
  };
}
