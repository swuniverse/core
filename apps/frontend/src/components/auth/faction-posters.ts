import type { CSSProperties } from 'react';
import { t } from '../../lib/i18n';

export interface FactionPoster {
  src: string;
  slogan: string;
  alt: string;
}

// Artwork only: which factions exist and their colours come from the API.
// shortcut: KI-Platzhalter, bis die Community-Ausschreibung eigene Plakate liefert.
const POSTERS: Record<string, FactionPoster> = {
  GALACTIC_EMPIRE: {
    src: '/landing/plakat-imperium.jpg',
    get slogan() { return t('Ordnung braucht Commander.'); },
    get alt() { return t('Plakat des Imperiums: TIE-Pilot vor einem Sternzerstörer und dem imperialen Wappen'); },
  },
  REBEL_ALLIANCE: {
    src: '/landing/plakat-rebellion.jpg',
    get slogan() { return t('Die Freiheit fliegt mit dir.'); },
    get alt() { return t('Plakat der Rebellion: Piloten vor dem Sternvogel-Wappen, X-Flügler im Steigflug'); },
  },
};

export function factionPoster(key: string): FactionPoster | undefined {
  return POSTERS[key];
}

/** Hands a faction colour from the database to the stylesheet. */
export function factionColor(color: string | undefined): CSSProperties | undefined {
  return color ? ({ '--mus-faction': color } as CSSProperties) : undefined;
}
