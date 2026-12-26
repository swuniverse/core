import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { FrontMissionTarget, TutorialStepDto } from '@swuniverse/shared';

type Target = Pick<FrontMissionTarget, 'systemId'>;
const STEPS: TutorialStepDto[] = [
  {
    id: 'overview',
    title: 'Das Lagezentrum',
    targets: ['front-overview'],
    text: 'Hier stehen alle Frontsysteme, die du kennst. Ab 21 Punkten hat eine Seite Einfluss, ab 61 die Kontrolle.',
  },
  {
    id: 'accept',
    title: 'Auftrag annehmen',
    targets: ['mission-list'],
    text: 'Wähle ein System und nimm einen Auftrag an. Wo das Ziel liegt, musst du selbst herausfinden.',
  },
  {
    id: 'ship',
    title: 'Im Schiff erfüllen',
    text: 'Öffne eines deiner Schiffe. Unter „Aufträge · Bürgerkrieg“ steht der nächste Schritt. Flieg ins System und such das Ziel mit den LSS: Es erscheint, sobald es in Reichweite ist. Dann scanne oder liefere wie gewohnt. Der Auftrag schließt sich von selbst ab.',
  },
  {
    id: 'limits',
    title: 'Dein Tageslimit',
    targets: ['mission-limit'],
    text: 'Du kannst täglich 5 Punkte beitragen, deine Fraktion 15 pro System. Jeder Punkt bringt dir 2 Ansehen. Um 03:00 Uhr verfallen offene Aufträge.',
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
    const t = run.target;
    const step = STEPS[index].id;
    const next =
      step === 'overview'
        ? '/'
        : step === 'ship'
          ? '/spacecraft'
          : `/missions?system=${t.systemId}`;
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
      Rundgang starten
    </button>
  );
}
