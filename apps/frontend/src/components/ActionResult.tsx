import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BbCodeText } from './BbCodeText';
import { CombatReportDialog, type CombatReport } from './spacecraft/CombatReportDialog';
import { t } from '../lib/i18n';

interface ActionResultProps {
  messages: string[];
  onClose: () => void;
  continueTo?: string;
  continueLabel?: string;
  /** Fleet fight log, opened from "Kampflog einsehen" (STU `spacecraft.twig` FIGHT_RESULTS). */
  combatReport?: CombatReport;
}

export function ActionResult({
  messages,
  onClose,
  continueTo,
  continueLabel = t('Weiter'),
  combatReport,
}: ActionResultProps) {
  const [expanded, setExpanded] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setLogOpen(false);
  }, [messages]);
  if (messages.length === 0) return null;

  // STU systeminformation.twig: six lines, the rest behind "Mehr anzeigen".
  const hidden = messages.length - 6;
  const visibleMessages = expanded || hidden <= 0 ? messages : messages.slice(0, 6);

  return (
    <section className="border border-swu-border bg-black/30 text-xs">
      <header className="flex items-center justify-between border-b border-swu-border px-3 py-1.5">
        <h2 className="font-bold text-swu-primary">{t('Meldung')}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Meldung schließen')}
          className="text-swu-muted hover:text-swu-accent"
        >
          ×
        </button>
      </header>
      <div className="space-y-1 px-3 py-2">
        {visibleMessages.map((message, index) => (
          <BbCodeText key={`${message}-${index}`} text={message} />
        ))}
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="mt-2 text-swu-primary hover:text-swu-accent"
          >
            {expanded ? t('Weniger anzeigen') : t('Mehr anzeigen ({{hidden}} weitere)', { hidden })}
          </button>
        )}
        {combatReport && (
          <button
            type="button"
            onClick={() => setLogOpen(true)}
            className="text-swu-primary hover:text-swu-accent"
          >
            {t('Kampflog einsehen')}
          </button>
        )}
        {continueTo && (
          <div>
            <Link className="text-swu-primary hover:text-swu-accent" to={continueTo}>
              {continueLabel}
            </Link>
          </div>
        )}
      </div>
      {logOpen && combatReport && (
        <CombatReportDialog report={combatReport} onClose={() => setLogOpen(false)} />
      )}
    </section>
  );
}

export function useActionResult() {
  const [result, setResult] = useState<{ messages: string[]; combatReport?: CombatReport }>({ messages: [] });
  const { pathname } = useLocation();

  useEffect(() => setResult({ messages: [] }), [pathname]);

  return {
    ...result,
    show: useCallback(
      (messages: string[], combatReport?: CombatReport) => setResult({ messages, combatReport }),
      [],
    ),
    clear: useCallback(() => setResult({ messages: [] }), []),
  };
}
