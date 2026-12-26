import type {
  FrontMissionKind,
  FrontMissionOrder,
  FrontSupply,
} from '@swuniverse/shared';

/** All mission kinds in display order. A new kind only needs an entry here and its steps in the ship panel. */
export const MISSION_TEXT: Record<
  FrontMissionKind,
  { name: string; task: string }
> = {
  SCAN: {
    name: 'Aufklärung',
    task: 'Ein gesuchtes Feld finden und scannen',
  },
  IDENTIFY: {
    name: 'Identifizierung',
    task: 'Ein unbekanntes Schiff finden und scannen',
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

/** The task of an accepted mission. It never names a position: the player searches with the LSS. */
export const missionGoal = (
  { kind, supply, targetName }: FrontMissionOrder,
  system: string,
) =>
  kind === 'SCAN'
    ? `Gesuchtes Feld in ${system} finden und scannen`
    : kind === 'IDENTIFY'
      ? `Unbekanntes Schiff in ${system} finden und scannen`
      : `${supply?.amount} ${supply?.name} an Kreuzer ${targetName} in ${system} liefern`;
