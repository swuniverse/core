import type { FrontMissionKind, FrontSupply } from '@swuniverse/shared';

/** All mission kinds in display order. A new kind only needs an entry here and its steps in the ship panel. */
export const MISSION_TEXT: Record<
  FrontMissionKind,
  { name: string; task: string }
> = {
  SCAN: {
    name: 'Aufklärung',
    task: 'Ein Feld anfliegen und den Sektor scannen',
  },
  IDENTIFY: {
    name: 'Identifizierung',
    task: 'Ein unbekanntes Schiff finden und über die NBS scannen',
  },
  SUPPLY: {
    name: 'Versorgung Schiff',
    task: 'Fracht an einen Kreuzer deiner Fraktion übergeben',
  },
};

/** The task as shown in the list; supply names the goods wanted. */
export const missionTask = (
  kind: FrontMissionKind,
  supply: FrontSupply | null | undefined,
) =>
  kind === 'SUPPLY' && supply
    ? `${supply.amount} ${supply.name} an einen Kreuzer deiner Fraktion übergeben`
    : MISSION_TEXT[kind].task;
