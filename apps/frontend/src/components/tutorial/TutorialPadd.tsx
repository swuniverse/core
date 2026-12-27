import { useFrontTour } from './FrontTour';
import { useEffect, useRef, useState } from 'react';
import type { TutorialStepDto, TutorialView } from '@swuniverse/shared';
import { BbCodeText } from '../BbCodeText';
import { useTutorial } from './useTutorial';
import { t } from '../../lib/i18n';

/** Pages load after the tutorial; only a target still missing after this time gets the hint. */
const MISSING_TARGET_DELAY_MS = 1500;

function findTargets(step: TutorialStepDto | null): HTMLElement[] {
  const keys = new Set(step?.targets ?? []);
  return Array.from(
    document.querySelectorAll<HTMLElement>('[data-tutorial]'),
  ).filter(
    (element) =>
      keys.has(element.dataset.tutorial ?? '') &&
      // Phone and desktop layouts share a page; only one of them is shown.
      (element.checkVisibility?.() ?? true),
  );
}

export function TutorialPadd({ view }: { view: TutorialView | null }) {
  const tour = useFrontTour()?.active;
  const touring = !!tour;
  const normal = useTutorial(tour ? null : view);
  const state = tour
    ? {
        tutorial: { steps: tour.steps },
        index: tour.index,
        step: tour.steps[tour.index],
        busy: false,
        back: () => tour.move(tour.index - 1),
        next: () => tour.move(tour.index + 1),
      }
    : normal;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [targetMissing, setTargetMissing] = useState(false);
  /** Follow the highlight once the player pages through; opening a page never scrolls it. */
  const paging = useRef(false);

  const step = state.tutorial ? state.step : null;

  useEffect(() => {
    setTargetMissing(false);
    if (!step?.targets?.length) return;
    let targets: HTMLElement[] = [];
    let pending: number | undefined;
    let settled = false;
    const update = () => {
      pending = undefined;
      const current = findTargets(step);
      targets
        .filter((element) => !current.includes(element))
        .forEach((element) => element.classList.remove('tutorial-target'));
      // Adding a class twice would count as a change and wake the observer again.
      current
        .filter((element) => !element.classList.contains('tutorial-target'))
        .forEach((element) => element.classList.add('tutorial-target'));
      if ((touring || paging.current) && current[0] && current[0] !== targets[0]) {
        current[0].scrollIntoView?.({ block: 'start' });
      }
      targets = current;
      setTargetMissing(settled && current.length === 0);
    };
    update();
    const hint = window.setTimeout(() => {
      settled = true;
      setTargetMissing(targets.length === 0);
    }, MISSING_TARGET_DELAY_MS);
    // Tabs, dialogs and loaded data change what is on the page; one check per burst is enough.
    const observer = new MutationObserver(() => {
      pending ??= window.setTimeout(update, 50);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['class'],
    });
    return () => {
      window.clearTimeout(hint);
      window.clearTimeout(pending);
      observer.disconnect();
      targets.forEach((element) => element.classList.remove('tutorial-target'));
    };
  }, [step, touring]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  if (!step || !state.tutorial) return null;
  const isFirst = state.index === 0;
  const isLast = state.index === state.tutorial.steps.length - 1;
  const buttonClass =
    'border border-swu-border bg-swu-bg px-3 py-1 text-xs text-swu-primary disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <aside
      aria-label={t('Tutorial')}
      data-front-tour={touring || undefined}
      className="tutorial-padd fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom,0px))] z-40 max-h-[48svh] overflow-y-auto border border-swu-border bg-swu-surface text-xs md:inset-x-auto md:bottom-4 md:left-auto md:right-4 md:z-[55] md:max-h-[calc(100svh-102px)] md:w-96"
    >
      <header className="flex items-center justify-between border-b border-swu-border bg-swu-header px-3 py-2">
        <h2 className="font-bold text-swu-accent">{step.title}</h2>
        {tour ? (
          <button className={buttonClass} onClick={tour.close}>
            {t('Überspringen')}
          </button>
        ) : (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label={t('Tutorial schließen')}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="px-2 text-swu-muted hover:text-swu-primary"
              onClick={() => setMenuOpen((open) => !open)}
            >
              ×
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-10 mt-1 w-64 border border-swu-border bg-swu-surface p-1"
              >
                <button
                  role="menuitem"
                  className="block w-full px-2 py-2 text-left hover:bg-swu-bg"
                  onClick={normal.dismiss}
                >
                  {t('Später')}
                </button>
                <button
                  role="menuitem"
                  className="block w-full px-2 py-2 text-left hover:bg-swu-bg"
                  onClick={() => void normal.finish()}
                >
                  {t('Tutorial dieser Seite beenden')}
                </button>
                <button
                  role="menuitem"
                  className="block w-full px-2 py-2 text-left hover:bg-swu-bg"
                  onClick={() => void normal.disable()}
                >
                  {t('Alle Tutorials abschalten')}
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      <div className="space-y-3 p-3">
        <BbCodeText
          text={step.text}
          className="text-xs leading-relaxed text-swu-text"
        />
        {targetMissing && (
          <p className="text-swu-muted">
            {t('Dieser Bereich ist gerade nicht zu sehen. Sobald du ihn öffnest, wird er markiert.')}
          </p>
        )}
        <div className="flex items-center justify-between gap-3 border-t border-swu-border pt-3">
          <span className="text-swu-muted">
            {t('Schritt {{visibleIndex}}/{{total}}', { visibleIndex: state.index + 1, total: state.tutorial.steps.length })}
          </span>
          <div className="flex gap-2">
            <button
              className={buttonClass}
              disabled={isFirst || state.busy}
              onClick={() => {
                paging.current = true;
                void state.back();
              }}
            >
              {t('Zurück')}
            </button>
            <button
              className={buttonClass}
              disabled={state.busy}
              onClick={() => {
                paging.current = true;
                void state.next();
              }}
            >
              {isLast
                ? t('Fertig')
                : step.waitFor
                  ? t('Überspringen')
                  : t('Weiter')}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
