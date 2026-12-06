import { Faction } from '@swuniverse/shared';
import { NpcKey } from '../auth/npc-account.service';

/** Die Gegner-Seite eines Spielers: Fraktionszone der Karte, NPC-Konto und Jäger-Klasse. */
export interface EnemySide {
  /** `galaxy_fields.factionZone` des Gegnerraums. */
  zone: 'REBEL' | 'EMPIRE';
  owner: NpcKey;
  fighterHullKey: string;
  /** Korvetten-Scout der Gegenseite (Auftrag Sabotage). */
  scoutHullKey: string;
}

const REBEL_SIDE: EnemySide = { zone: 'REBEL', owner: NpcKey.REBEL_SUPPLY, fighterHullKey: 'REBEL_FIGHTER_X_WING', scoutHullKey: 'REBEL_CORVETTE_BRAHATOK' };
const EMPIRE_SIDE: EnemySide = { zone: 'EMPIRE', owner: NpcKey.EMPIRE_SUPPLY, fighterHullKey: 'EMPIRE_FIGHTER_TIE_LN', scoutHullKey: 'EMPIRE_CORVETTE_LISTENER' };

/** Imperium-Spieler treffen auf Rebellen, Rebellen auf das Imperium. Ohne Fraktion: Rebellen als Gegner (Annahme). */
export function enemySideOf(faction: Faction | string | null | undefined): EnemySide {
  return faction === Faction.REBEL_ALLIANCE ? EMPIRE_SIDE : REBEL_SIDE;
}
