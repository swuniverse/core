import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { FirstStepDto, FirstStepKey } from '@swuniverse/shared';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { api } from '../../services/api';
import { t } from '../../lib/i18n';
import { catalogText } from '../../lib/server-text';

const TEXTS: Record<FirstStepKey, { title: (name: string) => string; hint: () => string }> = {
  BUILD: {
    title: () => t('Baue dein erstes Gebäude'),
    hint: () => t('Öffne deine Kolonie und dort das Baumenü. Energie, Wohnraum und Grundversorgung sind ein guter Anfang.'),
  },
  FOOD: {
    title: (name) => t('Erforsche: {{name}}', { name }),
    hint: () => t('Damit nutzt du Wasserfelder für mehr Grundversorgung. Sie lässt deine Bevölkerung wachsen.'),
  },
  ENERGY: {
    title: (name) => t('Erforsche: {{name}}', { name }),
    hint: () => t('Damit gewinnst du Energie auf Wasserfeldern. Du brauchst sie für jedes weitere Gebäude.'),
  },
  FLY: {
    title: () => t('Fliege mit deinem ersten Schiff'),
    hint: () => t('Es wartet im Orbit deiner Heimatwelt. Schalte die Langstreckensensoren ein und klicke auf ein Feld.'),
  },
  CHEMISTRY: {
    title: (name) => t('Erforsche: {{name}}', { name }),
    hint: () => t('Sie öffnet den Weg zu Kunststoff, Durastahl und Hypermaterie.'),
  },
  SHIPYARD: {
    title: (name) => t('Baue: {{name}}', { name }),
    hint: () => t('Der Weg dorthin ist lang. Setze die Forschung als Ziel, dann werden alle Voraussetzungen eingeplant.'),
  },
  OWN_SHIP: {
    title: () => t('Baue dein erstes eigenes Schiff'),
    hint: () => t('Kleine Schiffe startest du schon auf einer Landeplattform, größere baust du in der Werft.'),
  },
};

/** The starter path. It disappears once everything is done or tutorials are switched off. */
export function FirstSteps() {
  const [steps, setSteps] = useState<FirstStepDto[] | null>(null);

  useLiveEffect(() => {
    let active = true;
    void api
      .get<FirstStepDto[] | null>('/tutorial/first-steps')
      .then((value) => {
        if (active) setSteps(Array.isArray(value) ? value : null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const next = steps?.find((step) => !step.completed);
  if (!steps || !next) return null;
  const done = steps.filter((step) => step.completed).length;

  return (
    <section
      data-tutorial="first-steps"
      aria-label={t('Erste Schritte')}
      className="border border-swu-accent/50 bg-swu-surface/70 text-xs"
    >
      <header className="flex justify-between border-b border-swu-border px-3 py-2 font-bold text-swu-primary">
        <span>{t('Erste Schritte')}</span>
        <span className="font-mono text-swu-muted">
          {t('{{done}} von {{total}}', { done, total: steps.length })}
        </span>
      </header>
      <ol className="divide-y divide-swu-border/60">
        {steps.map((step) => {
          const title = TEXTS[step.key].title(catalogText(step.name ?? ''));
          if (step.completed)
            return (
              <li key={step.key} className="flex gap-2 px-3 py-1.5 text-swu-muted">
                <span className="text-swu-success">✓<span className="sr-only"> {t('Erledigt')}</span></span>
                {title}
              </li>
            );
          return (
            <li key={step.key}>
              <Link to={step.href} className="flex gap-2 px-3 py-1.5 hover:bg-white/5">
                <span aria-hidden className={step === next ? 'text-swu-accent' : 'text-swu-muted'}>○</span>
                <span>
                  <span className={step === next ? 'font-bold text-swu-accent' : 'text-swu-text'}>{title}</span>
                  {step === next && (
                    <span className="mt-0.5 block text-swu-muted">{TEXTS[step.key].hint()}</span>
                  )}
                </span>
                <span aria-hidden className="ml-auto text-swu-muted">→</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
