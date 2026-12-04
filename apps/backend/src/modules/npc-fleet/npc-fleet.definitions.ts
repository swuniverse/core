import { NpcKey } from '../auth/npc-account.service';

export interface NpcSquadronDef {
  /** Fleet name, shown with BBCode colour. */
  fleetName: string;
  /** Prefix of the ship names, counted up as "<prefix> 01" .. "<prefix> 10". */
  shipPrefix: string;
  shipClassKey: string;
  count: number;
}

export interface NpcOutpostDef {
  owner: NpcKey;
  /** Name of the trade post whose location the ships appear at. */
  tradePostName: string;
  flagship: { name: string; shipClassKey: string };
  squadrons: NpcSquadronDef[];
  /** Neutral port: the station never raises an alert and nobody fights on its field. */
  neutral?: boolean;
}

const colored = (color: string, label: string) =>
  `[color=${color}]${label}[/color]`;

const squadron = (
  color: string,
  label: string,
  shipClassKey: string,
): NpcSquadronDef => ({
  fleetName: `${colored(color, label)} Staffel`,
  shipPrefix: colored(color, label),
  shipClassKey,
  count: 10,
});

export const NPC_OUTPOSTS: NpcOutpostDef[] = [
  {
    owner: NpcKey.REBEL_SUPPLY,
    tradePostName: 'Versorgungskreuzer Freiheit',
    flagship: {
      name: '[color=blue][b]Versorgungskreuzer Freiheit[/b][/color]',
      shipClassKey: 'REBEL_CRUISER_TON_FALK',
    },
    squadrons: [
      squadron('red', 'Rot', 'REBEL_FIGHTER_X_WING'),
      squadron('green', 'Grün', 'REBEL_FIGHTER_X_WING'),
      squadron('yellow', 'Gold', 'REBEL_FIGHTER_Y_WING'),
      squadron('blue', 'Blau', 'REBEL_FIGHTER_B_WING'),
    ],
  },
  {
    owner: NpcKey.EMPIRE_SUPPLY,
    tradePostName: 'Imperialer Versorgungskreuzer Aurek',
    flagship: {
      name: '[color=red][b]Imperialer Versorgungskreuzer Aurek[/b][/color]',
      shipClassKey: 'EMPIRE_CRUISER_QUASAR_FIRE',
    },
    squadrons: [
      squadron('red', 'Alpha', 'EMPIRE_FIGHTER_TIE_LN'),
      squadron('#ff8c00', 'Bravo', 'EMPIRE_FIGHTER_TIE_LN'),
      squadron('white', 'Charlie', 'EMPIRE_FIGHTER_TIE_INTERCEPTOR'),
      squadron('#a0a0a0', 'Delta', 'EMPIRE_FIGHTER_TIE_SA'),
    ],
  },
  {
    owner: NpcKey.HUTT_CARTEL,
    tradePostName: 'The Roost',
    flagship: {
      name: '[color=yellow]The Roost[/color]',
      shipClassKey: 'NEUTRAL_STATION_ROOST',
    },
    squadrons: [],
    neutral: true,
  },
];

/** A single warship that patrols the territory of its faction: it flies `stepsPerTick` fields every main tick. */
export interface NpcPatrolDef {
  owner: NpcKey;
  name: string;
  shipClassKey: string;
  /** Galaxy zone (GalaxyField.factionZone) the ship never leaves. */
  zone: 'EMPIRE' | 'REBEL';
  stepsPerTick: number;
}

export const NPC_PATROLS: NpcPatrolDef[] = [
  {
    owner: NpcKey.EMPIRE_SUPPLY,
    name: '[color=red][b]Intimidator[/b][/color]',
    shipClassKey: 'EMPIRE_CRUISER_INTIMIDATOR',
    zone: 'EMPIRE',
    stepsPerTick: 5,
  },
];

/** Colour names the client cannot render, replaced in names that were already spawned. */
export const LEGACY_COLOR_TAGS: ReadonlyArray<[old: string, replacement: string]> = [
  ['[color=orange]', '[color=#ff8c00]'],
  ['[color=grey]', '[color=#a0a0a0]'],
];

export const shipNumber = (index: number) => String(index + 1).padStart(2, '0');
