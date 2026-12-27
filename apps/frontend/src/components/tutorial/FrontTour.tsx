import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { FrontMissionTarget, TutorialStepDto } from '@swuniverse/shared';
import { t } from '../../lib/i18n';

type Target = Pick<FrontMissionTarget, 'systemId'>;
const STEPS: TutorialStepDto[] = [
  {
    id: 'overview',
    get title() { return t('Das Lagezentrum'); },
    targets: ['front-overview'],
    get text() { return t('Hier stehen alle Frontsysteme, die du kennst. Ab 21 Punkten hat eine Seite Einfluss, ab 61 die Kontrolle.'); },
  },
  {
    id: 'accept',
    get title() { return t('Auftrag annehmen'); },
    targets: ['mission-list'],
    get text() { return t('Wähle ein System und nimm einen Auftrag an. Wo das Ziel liegt, musst du selbst herausfinden.'); },
  },
  {
    id: 'ship',
    get title() { return t('Im Schiff erfüllen'); },
    get text() { return t('Öffne eines deiner Schiffe. Flieg ins System und such das Ziel mit den LSS: Ein gesuchtes Feld leuchtet gelb, ein Schiff zählt wie jeder Kontakt als Zahl. Dann scanne oder liefere wie gewohnt. Der Auftrag schließt sich von selbst ab.'); },
  },
  {
    id: 'limits',
    get title() { return t('Dein Tageslimit'); },
    targets: ['mission-limit'],
    get text() { return t('Du kannst täglich 5 Punkte beitragen, deine Fraktion 15 pro System. Jeder Punkt bringt dir 2 Ansehen. Um 03:00 Uhr verfallen offene Aufträge.'); },
  },
];
interface Tour {
  start: (target: Target) => void;
  active: null | {
    steps: TutorialStepDto[];
    index: number;
    move: (index: number) => void;
    close: () => void;
  };
}
const Context = createContext<Tour | null>(null);
export const useFrontTour = () => useContext(Context);
export function FrontTourProvider({
  children,
}: {
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [run, setRun] = useState<{
    target: Target;
    index: number;
    path: string;
  } | null>(null);
  const path = location.pathname + location.search;
  useEffect(() => {
    setRun((current) => (current && current.path !== path ? null : current));
  }, [path]);
  const close = () => setRun(null);
  function move(index: number) {
    if (!run || index >= STEPS.length) {
      close();
      return;
    }
    const runTarget = run.target;
    const step = STEPS[index].id;
    const next =
      step === 'overview'
        ? '/'
        : step === 'ship'
          ? '/spacecraft'
          : `/missions?system=${runTarget.systemId}`;
    setRun({ ...run, index, path: next });
    if (next !== path) navigate(next);
  }
  function start(target: Target) {
    const next = '/';
    setRun({
      index: 0,
      target,
      path: next,
    });
    if (next !== path) navigate(next);
  }
  return (
    <Context.Provider
      value={{
        start,
        active: run?.path === path ? { index: run.index, steps: STEPS, move, close } : null,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function FrontTourButton({ target }: { target: Target }) {
  const tour = useFrontTour();
  if (!tour || tour.active) return null;
  return (
    <button
      type="button"
      className="text-xs text-swu-muted hover:text-swu-accent"
      onClick={() => tour.start(target)}
    >
      {t('Rundgang starten')}
    </button>
  );
}
