import type {
  StarmapContactReason,
  StarmapContactStance,
} from '@swuniverse/shared';
import { t } from '../../lib/i18n';

/** Display texts shared by the starmap ship markers and the contact panel. */
export const CONTACT_REASON_LABELS: Record<StarmapContactReason, string> = {
  get OWN() { return t('Eigenes Schiff'); },
  get ALLIANCE() { return t('Allianzschiff'); },
  get SHARED_LIVE_POSITION() { return t('Geteilte Position'); },
};

export const CONTACT_STANCE_LABELS: Record<StarmapContactStance, string> = {
  get FRIEND() { return t('Freund'); },
  get NEUTRAL() { return t('Neutral'); },
  get ENEMY() { return t('Feind'); },
};

/** Stance symbols, so the stance is recognisable without colour perception. */
export const CONTACT_STANCE_SYMBOLS: Record<StarmapContactStance, string> = {
  FRIEND: '+',
  NEUTRAL: '○',
  ENEMY: '×',
};
