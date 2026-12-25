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
      title: 'Wie finde ich die Kriegsfront?',
      targets: ['front-overview'],
      text: known
        ? 'Im Lagezentrum siehst du die Frontsysteme, die du schon kennst. Achte auf Systeme kurz vor einem Kontrollwechsel. Ein einziger Einsatz kann dort entscheiden, wer die Kontrolle behält.'
        : 'Du kennst noch kein Frontsystem. Auf der Hauptkarte gibt es fünf davon. Du musst ein solches System selbst erkunden. Ein Langstreckenscan allein reicht nicht. Du kannst den Rundgang auch ohne Ziel abschließen.',
    },
    {
      id: 'chart',
      title: 'Ein System erkunden',
      text: 'Fliege mit einem Schiff ins System. Nimm genug Crew mit. Schalte die Kurz- und Langstreckensensoren ein. Aktiviere dann das Astrometrie-Labor. Alle drei Systeme müssen intakt sein. Wähle in der Schiffsansicht „System kartographieren“.',
    },
    {
      id: 'finish-chart',
      title: 'Die Karte fertigstellen',
      text: 'Fliege alle Messpunkte im System an. Wähle dann „Kartographierung finalisieren (System)“. Warte drei Ticks. Danach gilt das System als erkundet. Gehört es zur Kriegsfront, erscheint es im Lagezentrum und unter „Einsätze“.',
    },
    {
      id: 'map',
      title: 'Die Front auf dem Holotisch',
      targets: ['front-toggle'],
      text: 'Öffne die Sternenkarte. Schalte „Kriegsfront“ ein. Rote Rahmen zeigen die Rebellenallianz, blaue das Imperium. Gelbe Rahmen zeigen umkämpfte Gebiete. Ein gestrichelter Rand zeigt Einfluss. Bei Kontrolle ist der Rand durchgezogen. Klicke für Details auf das System. Kolonien behalten ihre Besitzer. Auch das Territorium bleibt gleich.',
    },
    {
      id: 'control',
      title: 'Wer kontrolliert das System?',
      targets: ['front-control'],
      text:
        'Von −20 bis +20 ist das System umkämpft. Jenseits dieser Grenzen gewinnt eine Seite Einfluss. Bei +61 übernimmt die Rebellenallianz die Kontrolle, bei −61 das Imperium. Im Beispiel verschiebt dein Scan den Wert von ' +
        example +
        '. Das HoloNet meldet den Wechsel ohne Ortsangabe.',
    },
    {
      id: 'scan',
      title: imperial ? 'Aufklärung · −2 Punkte' : 'Aufklärung · +2 Punkte',
      targets: ['mission-scan'],
      text: 'Wähle „Zum Einsatz“. Prüfe die Warpenergie für Hin- und Rückflug. Fliege über die Schiffsansicht zum Ziel. Dein Schiff muss auf dem Galaxiefeld oder im System sein. Es braucht genug Crew und muss abgedockt sein. Für den Scan brauchst du aktive, intakte Langstreckensensoren.',
    },
    {
      id: 'supply',
      title: imperial ? 'Versorgung · −3 Punkte' : 'Versorgung · +3 Punkte',
      targets: ['mission-supply'],
      text: 'Lade 10 Doonium in den Frachtraum. Am Ziel wählst du „10 Doonium abgeben“. Erst dann verlässt die Fracht dein Schiff. Im Rundgang bleibt sie an Bord. Du kannst auch allein helfen, ganz ohne Kampf.',
    },
    {
      id: 'receipt',
      title: 'Was hat dein Einsatz bewirkt?',
      targets: ['mission-receipt'],
      text:
        'Die Quittung zeigt den Stand vor und nach dem Einsatz. Im Beispiel verändert deine Lieferung den Wert von ' +
        (imperial ? '−58 auf −61.' : '+58 auf +61.') +
        ' Du kannst jede Einsatzart pro Ziel einmal am Spieltag abschließen. Erst der Abschluss zählt.',
    },
    {
      id: 'limits',
      title: 'Wie viele Punkte kannst du beitragen?',
      text: 'Du kannst pro Spieltag insgesamt 5 Punkte beitragen. Deine Fraktion hat pro Ziel 15 Punkte. Die Annahme reserviert keine Punkte. Ist das Limit am Ziel erreicht, wähle ein anderes bekanntes System. Hast du deine 5 Punkte erreicht, warte bis 03:00 Uhr Berliner Zeit. Dann beginnt der nächste Spieltag. Offene Aufträge verfallen.',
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
    const step = run.steps[index].id;
    const next = !t
      ? path
      : ['overview', 'chart', 'finish-chart'].includes(step)
        ? '/'
        : step === 'map' || step === 'control'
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
