import type {
  FrontMissionKind,
  FrontMissionOrder,
  FrontSupply,
} from '@swuniverse/shared';
import { t } from './i18n';

/** All mission kinds in display order. A new kind only needs an entry here and in `missionGoal`. */
export const MISSION_TEXT: Record<
  FrontMissionKind,
  { name: string; task: string }
> = {
  SCAN: {
    get name() { return t('Aufklärung'); },
    get task() { return t('Ein gesuchtes Feld finden und scannen'); },
  },
  IDENTIFY: {
    get name() { return t('Identifizierung'); },
    get task() { return t('Ein unbekanntes Schiff finden und scannen'); },
  },
  SUPPLY: {
    get name() { return t('Versorgung Schiff'); },
    get task() { return t('Fracht an ein Schiff deiner Fraktion übergeben'); },
  },
};

/** The task as shown in the list; supply names the goods wanted. */
export const missionTask = (
  kind: FrontMissionKind,
  supply: FrontSupply | null | undefined,
) =>
  kind === 'SUPPLY' && supply
    ? t('{{amount}} {{name}} an ein Schiff deiner Fraktion übergeben', { amount: supply.amount, name: supply.name })
    : MISSION_TEXT[kind].task;

/** The task of an accepted mission. It never names a position: the player searches with the LSS. */
export const missionGoal = (
  { kind, supply, targetName }: FrontMissionOrder,
  system: string,
) =>
  kind === 'SCAN'
    ? t('Gesuchtes Feld in {{system}} finden und scannen', { system })
    : kind === 'IDENTIFY'
      ? t('Unbekanntes Schiff in {{system}} finden und scannen', { system })
      : t('{{amount}} {{name}} an die {{targetName}} in {{system}} liefern', { amount: String(supply?.amount), name: String(supply?.name), targetName: String(targetName), system });
