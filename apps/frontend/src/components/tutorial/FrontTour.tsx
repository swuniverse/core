import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import type { FrontMissionTarget, TutorialStepDto } from '@swuniverse/shared';

type Target = Pick<FrontMissionTarget, 'systemId' | 'cx' | 'cy' | 'layerId'>;
function stepsFor(known: boolean, imperial: boolean): TutorialStepDto[] {
  const example = imperial
    ? '−59 auf −61 für das Imperium'
    : '+59 auf +61 für die Rebellenallianz';
  return [
    {
      id: 'overview',
      title: 'Lagezentrum · Übung',
      targets: ['front-overview'],
      text: known
        ? 'Im Lagezentrum siehst du bekannte Frontsysteme und deine heutigen Einsätze. Achte auf Ziele nahe der Kontrollgrenze deiner Seite. Ein gegnerischer Einsatz kann dort die Kontrolle kippen. Dieser Rundgang kostet keine Fracht.'
        : 'Das Lagezentrum zeigt nur persönlich erkundete Frontsysteme. Erkunde zuerst ein System mit einem Schiff. Die Kartenebene allein reicht nicht. Du kannst diese Übung ohne Ziel abschließen und später wiederholen.',
    },
    {
      id: 'map',
      title: 'Holotisch · Kriegsfront',
      targets: ['front-toggle'],
      text: 'Auf der Sternenkarte blendest du mit „Kriegsfront“ die Markierungen ein. Beim Klick auf ein bekanntes System siehst du die Kontrolle. Kolonien behalten ihre Besitzer und das Territorium bleibt unverändert.',
    },
    {
      id: 'control',
      title: 'Wann wechselt die Kontrolle?',
      targets: ['front-control'],
      text:
        'Von −20 bis +20 ist ein System umkämpft. Danach hat eine Seite Einfluss. Ab +61 kontrolliert die Rebellenallianz das System, bei −61 oder weniger das Imperium. Ein Scan verschiebt die Kontrolle im Übungsbeispiel von ' +
        example +
        '. Im HoloNet erscheinen Zustandswechsel ohne Ortsangabe.',
    },
    {
      id: 'scan',
      title: imperial ? 'Aufklärung · −2 Punkte' : 'Aufklärung · +2 Punkte',
      targets: ['mission-scan'],
      text: '„Zum Einsatz“ öffnet die Aufträge. Prüfe die Warpenergie für Hin- und Rückflug und fliege über die Schiffsansicht. Dein eigenes bemanntes Schiff muss frei und einsatzbereit auf dem Galaxiefeld oder im System stehen. Zum Scannen brauchst du aktive, intakte Langstreckensensoren.',
    },
    {
      id: 'supply',
      title: imperial ? 'Versorgung · −3 Punkte' : 'Versorgung · +3 Punkte',
      targets: ['mission-supply'],
      text: 'Für eine echte Lieferung brauchst du 10 Doonium im Frachtraum am Ziel. Erst „10 Doonium abgeben“ verbraucht die Fracht. Die Annahme reserviert keine Punkte. In dieser Übung bleiben die Auftragsaktionen gesperrt. Du brauchst weder PvP noch eine Spielerallianz.',
    },
    {
      id: 'receipt',
      title: 'Quittung und Tageslimits',
      targets: ['mission-receipt'],
      text:
        'Die Quittung zeigt den Stand vor und nach dem Einsatz. Beispiel für eine Lieferung: ' +
        (imperial ? '−58 → −61.' : '+58 → +61.') +
        ' Jede Einsatzart zählt pro Ziel einmal am Spieltag. Du hast insgesamt 5 Punkte, deine Fraktion pro Ziel 15. Ist das Zielbudget voll, prüfe ein anderes bekanntes Ziel. Ist dein Budget voll, warte bis 03:00 Uhr Berliner Zeit. Dann verfallen auch offene Aufträge.',
    },
  ];
}
interface Tour {
  start: (target?: Target) => void;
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
  imperial,
}: {
  children: ReactNode;
  imperial: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [run, setRun] = useState<{
    target?: Target;
    index: number;
    steps: TutorialStepDto[];
    path: string;
  } | null>(null);
  const path = location.pathname + location.search;
  useEffect(() => {
    setRun((current) => (current && current.path !== path ? null : current));
  }, [path]);
  const close = () => setRun(null);
  function move(index: number) {
    if (!run || index >= run.steps.length) {
      close();
      return;
    }
    const t = run.target;
    const next = !t
      ? path
      : index === 0
        ? '/'
        : index < 3
          ? `/starmap?layer=${t.layerId}&x=${t.cx}&y=${t.cy}&front=1`
          : `/missions?system=${t.systemId}`;
    setRun({ ...run, index, path: next });
    if (next !== path) navigate(next);
  }
  function start(target?: Target) {
    const next = target ? '/' : path;
    setRun({
      index: 0,
      steps: stepsFor(!!target, imperial),
      target,
      path: next,
    });
    if (next !== path) navigate(next);
  }
  return (
    <Context.Provider
      value={{
        start,
        active: run?.path === path ? { ...run, move, close } : null,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function FrontTourButton({ target }: { target?: Target }) {
  const tour = useFrontTour();
  if (!tour || tour.active) return null;
  return (
    <button
      type="button"
      className="text-sm text-swu-primary underline"
      onClick={() => tour.start(target)}
    >
      Front-Rundgang starten
    </button>
  );
}
