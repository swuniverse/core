type Pip = 'full' | 'empty' | 'bar';

/** Rank insignia like STU's crew cards (Starfleet pips); `framed` marks flag officers. */
const INSIGNIA: Record<string, { pips: Pip[]; framed?: boolean }> = {
  CADET: { pips: ['bar'] },
  CREWMAN: { pips: ['bar', 'bar'] },
  ENSIGN: { pips: ['full'] },
  JUNIOR_LIEUTENANT: { pips: ['empty', 'full'] },
  LIEUTENANT: { pips: ['full', 'full'] },
  LIEUTENANT_COMMANDER: { pips: ['empty', 'full', 'full'] },
  COMMANDER: { pips: ['full', 'full', 'full'] },
  CAPTAIN: { pips: ['full', 'full', 'full', 'full'] },
  COMMODORE: { pips: ['full'], framed: true },
  ADMIRAL: { pips: ['full', 'full', 'full', 'full'], framed: true },
};

const PIP_CLASS: Record<Pip, string> = {
  full: 'size-2 rounded-full bg-swu-accent',
  empty: 'size-2 rounded-full border border-swu-accent',
  bar: 'h-2 w-[3px] bg-swu-accent',
};

export function CrewRankPips({ rank }: { rank: string }) {
  const insignia = INSIGNIA[rank];
  if (!insignia) return null;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center gap-0.5 align-middle ${insignia.framed ? 'border border-swu-accent px-0.5 py-px' : ''}`}
    >
      {insignia.pips.map((pip, index) => (
        <span key={index} data-pip={pip} className={`inline-block ${PIP_CLASS[pip]}`} />
      ))}
    </span>
  );
}
