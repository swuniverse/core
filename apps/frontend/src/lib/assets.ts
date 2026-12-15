import {
  getSwuPlanetAssetFileName,
  type SwuPlanetAssetInput,
} from '@swuniverse/shared';
import { FZ1_BUILDING_ART } from './fz1-building-art';
import {
  classifyBuildingArtEnvironment,
  type BuildingArtContext,
} from './building-art-environment';
import { resolveTerrainBuildingArt } from './terrain-building-art';

const ASSET_BASE = import.meta.env.VITE_ASSET_BASE_URL || '/assets';

export function navigationIcon(name: string, hover = false): string {
  return `${ASSET_BASE}/navigation/menu_${name}${hover ? 1 : 0}.png`;
}

/** Rang-Pin, `file` ist z. B. `I05.png` (siehe `prestigeRankFor`). */
export function rankPinImage(file: string): string {
  return `${ASSET_BASE}/ranks/${file}`;
}

export const COLONY_WORKERS_ICON = `${ASSET_BASE}/bev/bev_used_5_1.png`;

export function buttonImage(name: string): string {
  return `${ASSET_BASE}/buttons/${name}.png`;
}

export function alertStateImage(
  state: 'GREEN' | 'YELLOW' | 'RED',
  active = false,
): string {
  const color = state === 'GREEN' ? 'g' : state === 'YELLOW' ? 'y' : 'r';
  return `${ASSET_BASE}/buttons/alert${color}.png`;
}

/** Bild für Spielleitungs-Nachrichten (Order-66-Overlay), je Fraktion. */
export function orderBroadcastImage(
  faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null | undefined,
): string | null {
  switch (faction) {
    case 'REBEL_ALLIANCE':
      return `${ASSET_BASE}/avatars/Avatar_Rebellen.png`;
    case 'GALACTIC_EMPIRE':
      return `${ASSET_BASE}/avatars/Avatar_Imperium.png`;
    default:
      return null;
  }
}

export function factionAvatarImage(
  faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null | undefined,
): string | null {
  switch (faction) {
    case 'REBEL_ALLIANCE':
      return `${ASSET_BASE}/avatars/alliance-rebel-default.png`;
    case 'GALACTIC_EMPIRE':
      return `${ASSET_BASE}/avatars/alliance-imperial-default.png`;
    default:
      return null;
  }
}

/** Avatar of the fixed NPC trade networks (Imperium, Rebellen, neutral Hutten). */
export function npcTradeNetworkImage(networkId: number): string | null {
  return networkId === 800100001
    ? `${ASSET_BASE}/avatars/Avatar_Imperium.png`
    : networkId === 800100002
      ? `${ASSET_BASE}/avatars/Avatar_Rebellen.png`
      : networkId === 800100003
        ? `${ASSET_BASE}/avatars/Avatar_Neutral.png`
        : null;
}

const PNG_PLANET_IMAGES = new Set([
  800800044, 800800045, 800800046, 800800047, 800800048, 800800049, 800800050, 800800051, 800800052, 800800053, 800800054, 800800055,
]);

const PNG_PLANET_THUMBNAILS = new Set([
  800800044, 800800045, 800800046, 800800047, 800800048, 800800049, 800800050, 800800051, 800800052, 800800053, 800800054, 800800055,
]);

function planetAssetExtension(
  classId: number,
  thumbnail = false,
): 'gif' | 'png' {
  const pngSet = thumbnail ? PNG_PLANET_THUMBNAILS : PNG_PLANET_IMAGES;
  return pngSet.has(classId) ? 'png' : 'gif';
}

/**
 * SWU-Planeten: EINE PNG (assets/SWU_PLANETS, 150x150) fuer alle Groessen -
 * Detail- wie Karten-Ansicht skalieren sie per CSS bzw. Sprite-Groesse.
 * Rotation/Ring/Mond kommen aus Objektname + objectType, der Schild-Status
 * (nur mit errichtetem planetarem Schild) aus `shielded`.
 */
export function swuPlanetImage(input: SwuPlanetAssetInput): string | null {
  const file = getSwuPlanetAssetFileName(input);
  return file ? `${ASSET_BASE}/SWU_PLANETS/${file}` : null;
}

export function planetImage(
  classId: number,
  swu?: Omit<SwuPlanetAssetInput, 'classId'>,
): string {
  return (
    swuPlanetImage({ classId, ...swu }) ??
    `${ASSET_BASE}/planets/${classId}.${planetAssetExtension(classId)}`
  );
}

export function planetThumbnail(
  classId: number,
  swu?: Omit<SwuPlanetAssetInput, 'classId'>,
): string {
  return (
    swuPlanetImage({ classId, ...swu }) ??
    `${ASSET_BASE}/planets/${classId}s.${planetAssetExtension(classId, true)}`
  );
}

/**
 * Emoji-Fallback fuer die SYNTHETISCHEN classIds des SWU-Testsystems
 * (90000 + typeId*10 + variantIndex, siehe buildSwuTestClassId() in
 * apps/backend/.../swu-system-generator.ts). Die echten Grafiken liegen in
 * assets/SWU_PLANETS (siehe swuPlanetImage); das Emoji greift nur noch, wenn
 * das Bild nicht geladen werden kann.
 */
export const SWU_TEST_PLANET_EMOJI: Record<number, string> = {
  90010: '🌍', // Erdähnlich
  90020: '🌊', // Ozeanwelt
  90030: '🌲', // Waldplanet
  90040: '🐸', // Sumpf
  90050: '🦁', // Savanne
  90060: '🏜️', // Wüste
  90070: '⛰️', // Gebirgswelt
  90080: '❄️', // Tundraartig
  90090: '●', // Marsartig
  90100: '🧊', // Arktisch
  90110: '🏝️', // Archipel
  90120: '🌑', // Mondartig
  90130: '🌋', // Lavaplanet
  90140: '☠️', // Giftwelt
  90150: '🟠', // Gasplanet A
  90151: '●', // Gasplanet B
  90152: '●', // Gasplanet C
  90153: '🟣', // Gasplanet D
};

export function isSwuTestClassId(classId: number): boolean {
  return classId >= 90000 && classId < 91000;
}

const SHIP_CLASS_KEY_FILES: Record<string, string> = {
  REBEL_WORKBEE_DROID: 'rebel-workbee-droid.png',
  EMPIRE_WORKBEE_DROID: 'empire-workbee-droid.png',
  NEUTRAL_CORVETTE_K52: 'k52-strongarm.png',
  REBEL_FREIGHTER_HAWK: 'hawk-freighter.png',
  // Placeholder graphics of the escape pods until dedicated artwork exists.
  REBEL_ESCAPE_PODS: 'buoy/1.png',
  IMPERIAL_ESCAPE_PODS: 'buoy/2.png',
  REBEL_FREIGHTER_GR75: 'gr75-medium-transport.png',
  REBEL_FREIGHTER_BFF1: 'bff1-bulk-freighter.png',
  EMPIRE_FREIGHTER_ZETA: 'zeta-freighter.png',
  EMPIRE_FREIGHTER_ETA: 'eta-freighter.png',
  EMPIRE_FREIGHTER_MOSE: 'mose-freighter.png',
  SALVAGE_SHUTTLE_SHEATHIPEDE: 'sheathipede-shuttle.png',
  SALVAGE_FREIGHTER_MAXILLIPEDE: 'maxillipede-freighter.png',
  NEUTRAL_FREIGHTER_YT1300: 'yt-class-freighter.png',
  NEUTRAL_FREIGHTER_YT3100: 'yt3100-cargoweb.png',
  REBEL_COLONIZER_ICARUS: 'i-ts-colony-ship.png',
  EMPIRE_COLONIZER_SENTINEL: 'sentinel-class-landing-craft.png',
  REBEL_COLONIZER_CR90: 'cr25-troop-transport.png',
  EMPIRE_COLONIZER_LAMBDA_SETTLEMENT: 'gozanti-troop-transport.png',
  REBEL_CORVETTE_HAMMERHEAD: 'hammerhead-corvette.png',
  REBEL_CORVETTE_DEFENDER: 'defender-corvette.png',
  REBEL_CORVETTE_BRAHATOK: 'brahatok-corvette.png',
  REBEL_FRIGATE_CR90: 'cr90-frigate.png',
  REBEL_FRIGATE_NEBULON_B: 'nebulon-b-frigate.png',
  EMPIRE_SHUTTLE_LAMBDA: 'lambda-shuttle.png',
  EMPIRE_CORVETTE_RAIDER: 'raider-corvette.png',
  EMPIRE_CORVETTE_RENDILI: 'rendili-corvette.png',
  EMPIRE_CORVETTE_LISTENER: 'listener-corvette.png',
  REBEL_FIGHTER_X_WING: 'x-wing.png',
  REBEL_FIGHTER_Y_WING: 'y-wing.png',
  REBEL_FIGHTER_B_WING: 'b-wing.png',
  REBEL_SHUTTLE_U_WING: 'u-wing.png',
  EMPIRE_FIGHTER_TIE_LN: 'tie-ln.png',
  EMPIRE_FIGHTER_TIE_INTERCEPTOR: 'tie-interceptor.png',
  EMPIRE_FIGHTER_TIE_SA: 'tie-sa.png',
  SALVAGE_FIGHTER_N1: 'n1.png',
  SALVAGE_FIGHTER_ARC_170: 'arc-170.png',
  SALVAGE_FIGHTER_ETA_2: 'eta-2.png',
  SALVAGE_FIGHTER_DELTA_7: 'delta-7.png',
  SALVAGE_FIGHTER_VULTURE_DROID: 'vulture-droid.png',
  SALVAGE_FIGHTER_VULTURE_B_DROID: 'vulture-b-droid.png',
  SALVAGE_CRUISER_LUCREHULK: 'lucrehulk-freighter.png',
  EMPIRE_CRUISER_QUASAR_FIRE: 'quasar-fire-freighter.png',
  REBEL_CRUISER_TON_FALK: 'ton-falk-freighter.png',
  NEUTRAL_STATION_ROOST: 'roost-station.png',
  SALVAGE_FRIGATE_PELTA: 'pelta-frigate.png',
  SALVAGE_CORVETTE_ST_70: 'st-70-gunship.png',
  SALVAGE_CORVETTE_LAAT_I: 'laat-i-gunship.png',
  SALVAGE_CORVETTE_C70_CHARGER: 'c70-charger-corvette.png',
  EMPIRE_FRIGATE_LANCER: 'lancer-frigate.png',
  EMPIRE_FRIGATE_ARDENT: 'ardent-frigate.png',
  SALVAGE_FRIGATE_MUNIFICENT: 'munificent-frigate.png',
  REBEL_DESTROYER_MC40A: 'mc40a-destroyer.png',
  REBEL_DESTROYER_MC75: 'mc75-destroyer.png',
  EMPIRE_DESTROYER_ARQUITENS: 'arquitens-destroyer.png',
  EMPIRE_DESTROYER_ARRESTOR: 'arrestor-destroyer.png',
  REBEL_CRUISER_MC80: 'mc80-cruiser.png',
  EMPIRE_CRUISER_IMPERIAL: 'imperial-i-cruiser.png',
  SALVAGE_CRUISER_VENATOR: 'venator-cruiser.png',
  SALVAGE_CRUISER_PROVIDENCE: 'providence-cruiser.png',
  EMPIRE_CRUISER_INTIMIDATOR: 'intimidator-cruiser.png',
};

/** Top-down graphic drawn on the overview map in place of the position marker. */
const SHIP_CLASS_KEY_CURSOR_FILES: Record<string, string> = {
  REBEL_FREIGHTER_HAWK: 'hawk-freighter-cursor.png',
  REBEL_FREIGHTER_GR75: 'gr75-medium-transport-cursor.png',
  REBEL_FREIGHTER_BFF1: 'bff1-bulk-freighter-cursor.png',
  EMPIRE_FREIGHTER_ZETA: 'zeta-freighter-cursor.png',
  EMPIRE_FREIGHTER_ETA: 'eta-freighter-cursor.png',
  EMPIRE_FREIGHTER_MOSE: 'mose-freighter-cursor.png',
  SALVAGE_SHUTTLE_SHEATHIPEDE: 'sheathipede-shuttle-cursor.png',
  SALVAGE_FREIGHTER_MAXILLIPEDE: 'maxillipede-freighter-cursor.png',
  NEUTRAL_FREIGHTER_YT1300: 'yt-class-freighter-cursor.png',
  NEUTRAL_FREIGHTER_YT3100: 'yt3100-cargoweb-cursor.png',
  REBEL_COLONIZER_ICARUS: 'i-ts-colony-ship-cursor.png',
  EMPIRE_COLONIZER_SENTINEL: 'sentinel-class-landing-craft-cursor.png',
  REBEL_COLONIZER_CR90: 'cr25-troop-transport-cursor.png',
  EMPIRE_COLONIZER_LAMBDA_SETTLEMENT: 'gozanti-troop-transport-cursor.png',
  REBEL_CORVETTE_HAMMERHEAD: 'hammerhead-corvette-cursor.png',
  REBEL_CORVETTE_DEFENDER: 'defender-corvette-cursor.png',
  REBEL_CORVETTE_BRAHATOK: 'brahatok-corvette-cursor.png',
  REBEL_FRIGATE_CR90: 'cr90-frigate-cursor.png',
  REBEL_FRIGATE_NEBULON_B: 'nebulon-b-frigate-cursor.png',
  EMPIRE_SHUTTLE_LAMBDA: 'lambda-shuttle-cursor.png',
  EMPIRE_CORVETTE_RAIDER: 'raider-corvette-cursor.png',
  EMPIRE_CORVETTE_RENDILI: 'rendili-corvette-cursor.png',
  EMPIRE_CORVETTE_LISTENER: 'listener-corvette-cursor.png',
  REBEL_FIGHTER_X_WING: 'x-wing-cursor.png',
  REBEL_FIGHTER_Y_WING: 'y-wing-cursor.png',
  REBEL_FIGHTER_B_WING: 'b-wing-cursor.png',
  REBEL_SHUTTLE_U_WING: 'u-wing-cursor.png',
  EMPIRE_FIGHTER_TIE_LN: 'tie-ln-cursor.png',
  EMPIRE_FIGHTER_TIE_INTERCEPTOR: 'tie-interceptor-cursor.png',
  EMPIRE_FIGHTER_TIE_SA: 'tie-sa-cursor.png',
  SALVAGE_FIGHTER_N1: 'n1-cursor.png',
  SALVAGE_FIGHTER_ARC_170: 'arc-170-cursor.png',
  SALVAGE_FIGHTER_ETA_2: 'eta-2-cursor.png',
  SALVAGE_FIGHTER_DELTA_7: 'delta-7-cursor.png',
  SALVAGE_FIGHTER_VULTURE_DROID: 'vulture-droid-cursor.png',
  SALVAGE_FIGHTER_VULTURE_B_DROID: 'vulture-b-droid-cursor.png',
  SALVAGE_FRIGATE_PELTA: 'pelta-frigate-cursor.png',
  SALVAGE_CORVETTE_ST_70: 'st-70-gunship-cursor.png',
  SALVAGE_CORVETTE_LAAT_I: 'laat-i-gunship-cursor.png',
  SALVAGE_CORVETTE_C70_CHARGER: 'c70-charger-corvette-cursor.png',
  EMPIRE_FRIGATE_LANCER: 'lancer-frigate-cursor.png',
  EMPIRE_FRIGATE_ARDENT: 'ardent-frigate-cursor.png',
  SALVAGE_FRIGATE_MUNIFICENT: 'munificent-frigate-cursor.png',
  REBEL_DESTROYER_MC40A: 'mc40a-destroyer-cursor.png',
  REBEL_DESTROYER_MC75: 'mc75-destroyer-cursor.png',
  EMPIRE_DESTROYER_ARQUITENS: 'arquitens-destroyer-cursor.png',
  EMPIRE_DESTROYER_ARRESTOR: 'arrestor-destroyer-cursor.png',
  REBEL_CRUISER_MC80: 'mc80-cruiser-cursor.png',
  EMPIRE_CRUISER_IMPERIAL: 'imperial-i-cruiser-cursor.png',
  SALVAGE_CRUISER_VENATOR: 'venator-cruiser-cursor.png',
  SALVAGE_CRUISER_PROVIDENCE: 'providence-cruiser-cursor.png',
  EMPIRE_CRUISER_INTIMIDATOR: 'intimidator-cruiser-cursor.png',
  SALVAGE_CRUISER_LUCREHULK: 'lucrehulk-freighter-cursor.png',
  EMPIRE_CRUISER_QUASAR_FIRE: 'quasar-fire-freighter-cursor.png',
  REBEL_CRUISER_TON_FALK: 'ton-falk-freighter-cursor.png',
};

export function shipCursorImage(shipClassKey?: string | null): string | null {
  const file = shipClassKey
    ? SHIP_CLASS_KEY_CURSOR_FILES[shipClassKey]
    : undefined;
  return file ? `${ASSET_BASE}/ships/${file}` : null;
}

export function shipClassPortrait(shipClassKey?: string | null): string | undefined {
  const file = shipClassKey ? SHIP_CLASS_KEY_FILES[shipClassKey] : undefined;
  return file ? `${ASSET_BASE}/ships/${file}` : undefined;
}

export function shipImage(
  shipClassId: number,
  shipClassKey?: string | null,
): string {
  return shipClassPortrait(shipClassKey) ?? `${ASSET_BASE}/ships/${shipClassId}.png`;
}

const GENERATED_BUILDING_FILES: Record<number, string> = {
  1: '1-admingebaude.png',
  800300013: '800300013-rebel-wohnkomplex-map-v1.png',
  800300014: '800300013-rebel-wohnkomplex-map-v1.png',
  800300015: '800300013-rebel-wohnkomplex-map-v1.png',
  800300016: '800300016-imperial-wohnkomplex-map-v1.png',
  800300017: '800300016-imperial-wohnkomplex-map-v1.png',
  800300018: '800300016-imperial-wohnkomplex-map-v1.png',
  800300019: '800300019-rebel-orbital-habitat-map-v2.png',
  800300020: '800300019-rebel-orbital-habitat-map-v2.png',
  800300021: '800300021-imperial-orbital-habitat-map-v2.png',
  800300022: '800300021-imperial-orbital-habitat-map-v2.png',
  800300023: '800300023-rebel-habitatkuppel-map-v1.png',
  800300024: '800300023-rebel-habitatkuppel-map-v1.png',
  800300025: '800300023-rebel-habitatkuppel-map-v1.png',
  800300026: '800300026-imperial-habitatkuppel-map-v1.png',
  800300027: '800300026-imperial-habitatkuppel-map-v1.png',
  800300028: '800300026-imperial-habitatkuppel-map-v1.png',
  800300029: '800300029-rebel-versorgungskuppel-map-v1.png',
  800300030: '800300029-rebel-versorgungskuppel-map-v1.png',
  800300031: '800300031-imperial-versorgungskuppel-map-v1.png',
  800300032: '800300031-imperial-versorgungskuppel-map-v1.png',
  800300033: '800300033-rebel-siedlung-map-v2.png',
  800300034: '800300033-rebel-siedlung-map-v2.png',
  800300035: '800300033-rebel-siedlung-map-v2.png',
  800300036: '800300036-imperial-siedlung-map-v2.png',
  800300037: '800300036-imperial-siedlung-map-v2.png',
  800300038: '800300036-imperial-siedlung-map-v2.png',
  800300039: '800300039-hauptkuppel.png',
  800300041: '800300039-hauptkuppel.png',
  800300043: '800300043-stadtkomplex.png',
  800300046: '800300043-stadtkomplex.png',
  800300105: '800300105-rebel-hydrokultur-map-v1.png',
  800300106: '800300105-rebel-hydrokultur-map-v1.png',
  800300107: '800300105-rebel-hydrokultur-map-v1.png',
  800300108: '800300108-imperial-bantha-farm-map-v1.png',
  800300109: '800300108-imperial-bantha-farm-map-v1.png',
  800300110: '800300108-imperial-bantha-farm-map-v1.png',
  800300111: '800300111-rebel-aqua-zuchtanlage-map-v1.png',
  800300112: '800300111-rebel-aqua-zuchtanlage-map-v1.png',
  800300113: '800300111-rebel-aqua-zuchtanlage-map-v1.png',
  800300114: '800300114-imperial-nerf-zucht-map-v1.png',
  800300115: '800300114-imperial-nerf-zucht-map-v1.png',
  800300116: '800300114-imperial-nerf-zucht-map-v1.png',
  800300117: '800300117-rebel-kryo-zuchtanlage-map-v1.png',
  800300118: '800300117-rebel-kryo-zuchtanlage-map-v1.png',
  800300119: '800300117-rebel-kryo-zuchtanlage-map-v1.png',
  800300120: '800300120-imperial-kryo-nerf-zucht-map-v1.png',
  800300121: '800300120-imperial-kryo-nerf-zucht-map-v1.png',
  800300122: '800300120-imperial-kryo-nerf-zucht-map-v1.png',
  800300123: '800300123-rebel-orbital-fallstation-map-v2.png',
  800300124: '800300123-rebel-orbital-fallstation-map-v2.png',
  800300125: '800300125-imperial-anti-grav-trainingszentrum-map-v2.png',
  800300126: '800300125-imperial-anti-grav-trainingszentrum-map-v2.png',
  800300127: '800300127-rebel-cantina-map-v1.png',
  800300128: '800300127-rebel-cantina-map-v1.png',
  800300129: '800300129-imperial-cantina-map-v1.png',
  800300130: '800300129-imperial-cantina-map-v1.png',
  22010500: '22010500-bar.png',
  800300131: '800300131-rebel-blaue-milch-brauerei-map-v1.png',
  800300132: '800300131-rebel-blaue-milch-brauerei-map-v1.png',
  22020200: '22020200-ale-brauerei.png',
  800300133: '800300133-imperial-mandalorianischer-grog-destille-map-v1.png',
  800300134: '800300133-imperial-mandalorianischer-grog-destille-map-v1.png',
  800300135: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300136: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300137: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300138: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300139: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300140: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300141: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300142: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300143: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300144: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300145: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300146: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300147: '800300147-rebel-klimakontrollzentrum-map-v2.png',
  800300148: '800300147-rebel-klimakontrollzentrum-map-v2.png',
  800300149: '800300149-imperial-klimakontrollzentrum-map-v2.png',
  800300150: '800300149-imperial-klimakontrollzentrum-map-v2.png',
  800300155: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300156: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300157: '800300135-rebel-klimakontroll-farm-map-v2.png',
  800300158: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300159: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300160: '800300138-imperial-klimakontroll-bantha-farm-map-v2.png',
  800300161: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300162: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300163: '800300141-rebel-klimakontroll-zuchtanlage-map-v2.png',
  800300164: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300165: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300166: '800300144-imperial-klimakontroll-nerf-zucht-map-v2.png',
  800300167: '800300167-campingplatz.png',
  24010200: '24010200-bibliothek.png',
  800300169: '800300169-kampfsport-arena.png',
  24010400: '24010400-brunnenplatz.png',
  800300171: '800300171-exotarium.png',
  800300173: '800300173-vibro-klingen-halle.png',
  24020400: '24020400-denkmal.png',
  800300175: '800300175-freizeitpark.png',
  800300177: '800300177-arena.png',
  24030500: '24030500-borse.png',
  800300179: '800300179-grav-ball-arena.png',
  800300180: '800300179-grav-ball-arena.png',
  800300182: '800300182-jagdgrunde.png',
  800300183: '800300182-jagdgrunde.png',
  800300185: '800300185-sport-arena.png',
  800300186: '800300185-sport-arena.png',
  800300188: '800300188-fischgrunde.png',
  800300189: '800300188-fischgrunde.png',
  800300191: '800300191-trainingshalle.png',
  800300193: '800300193-blaster-schiessstand.png',
  25030500: '25030500-ausbildungsstatte-physiotherapie.png',
  800300195: '800300179-grav-ball-arena.png',
  800300196: '800300179-grav-ball-arena.png',
  800300198: '800300182-jagdgrunde.png',
  800300199: '800300182-jagdgrunde.png',
  800300201: '800300185-sport-arena.png',
  800300202: '800300185-sport-arena.png',
  800300204: '800300188-fischgrunde.png',
  800300205: '800300188-fischgrunde.png',
  800300207: '800300207-rebel-galazit-raffinerie-map-v2.png',
  800300208: '800300208-imperial-galazit-raffinerie-map-v2.png',
  800300213: '800300213-rebel-nitrium-raffinerie-map-v2.png',
  800300214: '800300214-imperial-nitrium-raffinerie-map-v2.png',
  800300219: '800300219-rebel-magnesit-raffinerie-map-v2.png',
  800300220: '800300220-imperial-magnesit-raffinerie-map-v2.png',
  800300225: '800300225-rebel-neuranium-raffinerie-map-v2.png',
  800300226: '800300226-imperial-neuranium-raffinerie-map-v2.png',
  800300231: '800300231-rebel-talgonit-raffinerie-map-v2.png',
  800300232: '800300232-imperial-talgonit-raffinerie-map-v2.png',
  800300259: '800300259-rebel-ionensegel-map-v1.png',
  800300260: '800300259-rebel-ionensegel-map-v1.png',
  800300261: '800300259-rebel-ionensegel-map-v1.png',
  800300262: '800300262-imperial-ionensegel-kollektor-map-v1.png',
  800300263: '800300262-imperial-ionensegel-kollektor-map-v1.png',
  800300264: '800300262-imperial-ionensegel-kollektor-map-v1.png',
  800300265: '800300265-rebel-gezeitenkraftwerk-map-v1.png',
  800300266: '800300265-rebel-gezeitenkraftwerk-map-v1.png',
  800300267: '800300265-rebel-gezeitenkraftwerk-map-v1.png',
  800300268: '800300268-imperial-gezeitenkraftwerk-map-v1.png',
  800300269: '800300268-imperial-gezeitenkraftwerk-map-v1.png',
  800300270: '800300268-imperial-gezeitenkraftwerk-map-v1.png',
  800300271: '800300271-rebel-orbital-solarkollektor-map-v1.png',
  800300272: '800300271-rebel-orbital-solarkollektor-map-v1.png',
  800300273: '800300273-imperial-orbital-solarkollektor-map-v1.png',
  800300274: '800300273-imperial-orbital-solarkollektor-map-v1.png',
  800300275: '800300275-rebel-fusionsreaktor-map-v2.png',
  800300276: '800300275-rebel-fusionsreaktor-map-v2.png',
  800300277: '800300277-imperial-fusionsreaktor-map-v2.png',
  800300278: '800300277-imperial-fusionsreaktor-map-v2.png',
  800300279: '800300279-rebel-solarspiegel-map-v1.png',
  800300280: '800300279-rebel-solarspiegel-map-v1.png',
  800300281: '800300279-rebel-solarspiegel-map-v1.png',
  800300282: '800300282-imperial-solarspiegel-map-v1.png',
  800300283: '800300282-imperial-solarspiegel-map-v1.png',
  800300284: '800300282-imperial-solarspiegel-map-v1.png',
  800300285: '800300285-rebel-solarfokus-map-v1.png',
  800300286: '800300285-rebel-solarfokus-map-v1.png',
  800300287: '800300287-imperial-solarfokus-map-v1.png',
  800300288: '800300287-imperial-solarfokus-map-v1.png',
  800300289: '800300289-rebel-stroemungsanker-map-v1.png',
  800300290: '800300289-rebel-stroemungsanker-map-v1.png',
  800300291: '800300291-imperial-stroemungsanker-map-v1.png',
  800300292: '800300291-imperial-stroemungsanker-map-v1.png',
  800300293: '800300293-rebel-stroemungsturbinen-map-v1.png',
  800300294: '800300293-rebel-stroemungsturbinen-map-v1.png',
  800300295: '800300293-rebel-stroemungsturbinen-map-v1.png',
  800300296: '800300296-imperial-stroemungsturbinen-map-v1.png',
  800300297: '800300296-imperial-stroemungsturbinen-map-v1.png',
  800300298: '800300296-imperial-stroemungsturbinen-map-v1.png',
  800300299: '800300299-plasmareaktor.png',
  800300301: '800300299-plasmareaktor.png',
  800300303: '800300303-hypermaterie-reaktor.png',
  800300305: '800300303-hypermaterie-reaktor.png',
  800300307: '800300307-rebel-thermal-extraktor-map-v2.png',
  800300308: '800300308-imperial-thermal-extraktor-map-v2.png',
  800300309: '800300309-rebel-thermalkraftwerk-map-v2.png',
  800300310: '800300310-imperial-thermalkraftwerk-map-v2.png',
  800300311: '800300311-rebel-hyperraum-spulen-fabrik-map-v2.png',
  800300312: '800300312-imperial-hyperraum-spulen-fabrik-map-v2.png',
  800300317: '800300317-rebel-laminanium-schaltkreis-fabrik-map-v2.png',
  800300318: '800300318-imperial-laminanium-schaltkreis-fabrik-map-v2.png',
  800300323: '800300323-rebel-phasenkonverter-fabrik-map-v2.png',
  800300324: '800300324-imperial-phasenkonverter-fabrik-map-v2.png',
  800300329: '800300329-rebel-speicherchip-fabrik-map-v2.png',
  800300330: '800300330-imperial-speicherchip-fabrik-map-v2.png',
  800300335: '800300335-rebel-mikrodyne-fabrik-map-v2.png',
  800300336: '800300336-imperial-mikrodyne-fabrik-map-v2.png',
  800300345: '800300345-rebel-allianz-schule-map-v2.png',
  800300346: '800300345-rebel-allianz-schule-map-v2.png',
  800300347: '800300347-imperial-kampftrainingslager-map-v2.png',
  800300348: '800300347-imperial-kampftrainingslager-map-v2.png',
  800300349: '800300349-rebel-holo-simulator-map-v2.png',
  800300350: '800300349-rebel-holo-simulator-map-v2.png',
  800300351: '800300351-imperial-holo-simulator-map-v2.png',
  800300352: '800300351-imperial-holo-simulator-map-v2.png',
  800300353: '800300353-rebel-holo-generator-map-v2.png',
  800300354: '800300353-rebel-holo-generator-map-v2.png',
  800300355: '800300355-imperial-holo-generator-map-v2.png',
  800300356: '800300355-imperial-holo-generator-map-v2.png',
  800300357: '800300357-holo-kern.png',
  800300359: '800300357-holo-kern.png',
  800300361: '800300361-holo-komplex.png',
  800300363: '800300361-holo-komplex.png',
  800300365: '800300365-freie-universitat.png',
  45010200: '45010200-athenaeum.png',
  800300367: '800300367-halle-der-krieger.png',
  45010500: '45010500-borsenzentrum.png',
  800300369: '800300369-rebel-allianz-akademie-map-v1.png',
  800300370: '800300369-rebel-allianz-akademie-map-v1.png',
  800300371: '800300371-imperial-imperiale-militaerakademie-map-v1.png',
  800300372: '800300371-imperial-imperiale-militaerakademie-map-v1.png',
  800300373: '800300373-rebel-doonium-schmelze-map-v1.png',
  800300374: '800300373-rebel-doonium-schmelze-map-v1.png',
  800300375: '800300375-imperial-doonium-schmelze-map-v1.png',
  800300376: '800300375-imperial-doonium-schmelze-map-v1.png',
  800300377: '800300377-rebel-hypermaterie-synthesizer-map-v1.png',
  800300378: '800300377-rebel-hypermaterie-synthesizer-map-v1.png',
  800300379: '800300377-rebel-hypermaterie-synthesizer-map-v1.png',
  61020200: '800300377-deuteriumsynthesizer.png',
  800300380: '800300380-imperial-hypermaterie-synthesizer-map-v1.png',
  800300381: '800300380-imperial-hypermaterie-synthesizer-map-v1.png',
  800300382: '800300380-imperial-hypermaterie-synthesizer-map-v1.png',
  61020400: '800300377-deuteriumsynthesizer.png',
  61020500: '800300377-deuteriumsynthesizer.png',
  800300383: '800300383-rebel-tibanna-extraktor-map-v1.png',
  800300384: '800300383-rebel-tibanna-extraktor-map-v1.png',
  800300385: '800300385-imperial-tibanna-extraktor-map-v1.png',
  800300386: '800300385-imperial-tibanna-extraktor-map-v1.png',
  800300387: '800300387-rebel-hypermaterie-pumpe-map-v1.png',
  800300388: '800300387-rebel-hypermaterie-pumpe-map-v1.png',
  61040200: '800300387-deuterium-pumpe.png',
  800300389: '800300389-imperial-hypermaterie-pumpe-map-v1.png',
  800300390: '800300389-imperial-hypermaterie-pumpe-map-v1.png',
  61040400: '800300387-deuterium-pumpe.png',
  61040500: '800300387-deuterium-pumpe.png',
  800300391: '800300391-rebel-phrik-mine-map-v1.png',
  800300392: '800300391-rebel-phrik-mine-map-v1.png',
  800300393: '800300391-rebel-phrik-mine-map-v1.png',
  800300394: '800300394-imperial-phrik-mine-map-v1.png',
  800300395: '800300394-imperial-phrik-mine-map-v1.png',
  800300396: '800300394-imperial-phrik-mine-map-v1.png',
  800300397: '800300397-rebel-aurodium-mine-map-v1.png',
  800300398: '800300398-imperial-aurodium-mine-map-v1.png',
  800300399: '800300399-rebel-kyber-kristallmine-map-v1.png',
  800300400: '800300399-rebel-kyber-kristallmine-map-v1.png',
  800300401: '800300399-rebel-kyber-kristallmine-map-v1.png',
  61210200: '800300399-dilithium-mine.png',
  800300402: '800300402-imperial-kyber-kristallmine-map-v1.png',
  800300403: '800300402-imperial-kyber-kristallmine-map-v1.png',
  800300404: '800300402-imperial-kyber-kristallmine-map-v1.png',
  61210400: '800300399-dilithium-mine.png',
  61210500: '800300399-dilithium-mine.png',
  800300405: '800300405-rebel-partikel-beschleuniger-map-v1.png',
  800300406: '800300405-rebel-partikel-beschleuniger-map-v1.png',
  800300407: '800300407-imperial-partikel-beschleuniger-map-v1.png',
  800300408: '800300407-imperial-partikel-beschleuniger-map-v1.png',
  800300409: '800300409-rebel-transparistahl-manufaktur-map-v1.png',
  800300410: '800300409-rebel-transparistahl-manufaktur-map-v1.png',
  62020200: '800300409-aluminiumwerk.png',
  800300411: '800300411-imperial-transparistahl-manufaktur-map-v1.png',
  800300412: '800300411-imperial-transparistahl-manufaktur-map-v1.png',
  62020400: '800300409-aluminiumwerk.png',
  62020500: '800300409-aluminiumwerk.png',
  800300413: '800300413-rebel-plasmakonverter-map-v2.png',
  800300414: '800300413-rebel-plasmakonverter-map-v2.png',
  800300415: '800300415-imperial-plasmakonverter-map-v2.png',
  800300416: '800300415-imperial-plasmakonverter-map-v2.png',
  800300417: '800300417-rebel-phrik-raffinerie-map-v1.png',
  800300418: '800300417-rebel-phrik-raffinerie-map-v1.png',
  800300419: '800300419-imperial-phrik-raffinerie-map-v1.png',
  800300420: '800300419-imperial-phrik-raffinerie-map-v1.png',
  800300421: '800300421-rebel-durastahl-schmiede-map-v1.png',
  800300422: '800300421-rebel-durastahl-schmiede-map-v1.png',
  800300423: '800300423-imperial-durastahl-schmiede-map-v1.png',
  800300424: '800300423-imperial-durastahl-schmiede-map-v1.png',
  800300425: '800300425-rebel-aurodium-presse-map-v1.png',
  800300426: '800300426-imperial-aurodium-presse-map-v1.png',
  71010100: '71010100-forschungslabor.png',
  71010300: '71010300-forschungslabor.png',
  71910100: '71910100-rebel-orbitales-forschungslabor-map-v2.png',
  71910199: '71910100-rebel-orbitales-forschungslabor-map-v2.png',
  71910300: '71910300-imperial-orbitales-forschungslabor-map-v2.png',
  71910399: '71910300-imperial-orbitales-forschungslabor-map-v2.png',
  800300435: '800300435-rebel-forschungszentrum-i-map-v1.png',
  800300436: '800300435-rebel-forschungszentrum-i-map-v1.png',
  800300437: '800300437-imperial-forschungszentrum-i-map-v1.png',
  800300438: '800300437-imperial-forschungszentrum-i-map-v1.png',
  800300439: '800300439-rebel-forschungszentrum-ii-map-v1.png',
  800300440: '800300439-rebel-forschungszentrum-ii-map-v1.png',
  800300441: '800300441-imperial-forschungszentrum-ii-map-v1.png',
  800300442: '800300441-imperial-forschungszentrum-ii-map-v1.png',
  800300443: '800300443-rebel-forschungszentrum-stufe-iii-map-v2.png',
  800300444: '800300443-rebel-forschungszentrum-stufe-iii-map-v2.png',
  800300445: '800300445-imperial-forschungszentrum-stufe-iii-map-v2.png',
  800300446: '800300445-imperial-forschungszentrum-stufe-iii-map-v2.png',
  800300447: '800300447-forschungszentrum-iii-mit-hypermaterie-labor.png',
  800300449: '800300447-forschungszentrum-iii-mit-hypermaterie-labor.png',
  800300451: '800300451-modul-forschungszentrum.png',
  800300453: '800300451-modul-forschungszentrum.png',
  800300455: '800300455-modul-fz-mit-hypermaterie-labor.png',
  800300457: '800300455-modul-fz-mit-hypermaterie-labor.png',
  800300459: '800300459-modul-fz-mit-legierungslabor.png',
  800300461: '800300459-modul-fz-mit-legierungslabor.png',
  800300463: '800300463-gebaude-forschungszentrum.png',
  800300465: '800300463-gebaude-forschungszentrum.png',
  800300467: '800300467-gebaude-fz-mit-hypermaterie-labor.png',
  800300469: '800300467-gebaude-fz-mit-hypermaterie-labor.png',
  800300471: '800300471-gebaude-fz-mit-legierungslabor.png',
  800300473: '800300471-gebaude-fz-mit-legierungslabor.png',
  800300475: '800300475-untergrund-forschungszentrum.png',
  800300477: '800300475-untergrund-forschungszentrum.png',
  800300479: '800300479-untergrund-fz-mit-hypermaterie-labor.png',
  800300481: '800300479-untergrund-fz-mit-hypermaterie-labor.png',
  800300483: '800300483-untergrund-fz-mit-legierungslabor.png',
  800300485: '800300483-untergrund-fz-mit-legierungslabor.png',
  800300487: '800300487-raumkonstrukt-forschungszentrum.png',
  800300489: '800300487-raumkonstrukt-forschungszentrum.png',
  800300491: '800300491-raumkonstrukt-fz-mit-hypermaterie-labor.png',
  800300493: '800300491-raumkonstrukt-fz-mit-hypermaterie-labor.png',
  800300495: '800300495-raumkonstrukt-fz-mit-legierungslabor.png',
  800300497: '800300495-raumkonstrukt-fz-mit-legierungslabor.png',
  800300499: '800300499-rebel-aussenposten-map-v1.png',
  800300500: '800300499-rebel-aussenposten-map-v1.png',
  800300501: '800300501-imperial-aussenposten-map-v1.png',
  800300502: '800300501-imperial-aussenposten-map-v1.png',
  800300503: '800300503-rebel-landeplattform-map-v1.png',
  800300504: '800300503-rebel-landeplattform-map-v1.png',
  800300505: '800300505-imperial-landeplattform-map-v1.png',
  800300506: '800300505-imperial-landeplattform-map-v1.png',
  800300507: '800300507-rebel-raumbahnhof-map-v1.png',
  800300508: '800300507-rebel-raumbahnhof-map-v1.png',
  800300509: '800300509-imperial-raumbahnhof-map-v1.png',
  800300510: '800300509-imperial-raumbahnhof-map-v1.png',
  800300511: '800300511-rebel-raumhafen-map-v2.png',
  800300512: '800300511-rebel-raumhafen-map-v2.png',
  800300513: '800300513-imperial-raumhafen-map-v2.png',
  800300514: '800300513-imperial-raumhafen-map-v2.png',
  800300515: '800300515-rebel-versorgungslager-map-v1.png',
  800300516: '800300515-rebel-versorgungslager-map-v1.png',
  800300517: '800300517-imperial-versorgungslager-map-v1.png',
  800300518: '800300517-imperial-versorgungslager-map-v1.png',
  800300519: '800300519-rebel-waffenmodulfertigung-map-v1.png',
  800300520: '800300519-rebel-waffenmodulfertigung-map-v1.png',
  800300521: '800300521-imperial-waffenmodulfertigung-map-v1.png',
  800300522: '800300521-imperial-waffenmodulfertigung-map-v1.png',
  800300523: '800300523-rebel-schildmodulfertigung-map-v1.png',
  800300524: '800300523-rebel-schildmodulfertigung-map-v1.png',
  800300525: '800300525-imperial-schildmodulfertigung-map-v1.png',
  800300526: '800300525-imperial-schildmodulfertigung-map-v1.png',
  800300527: '800300527-rebel-antriebsmodulfertigung-map-v1.png',
  800300528: '800300527-rebel-antriebsmodulfertigung-map-v1.png',
  800300529: '800300529-imperial-antriebsmodulfertigung-map-v1.png',
  800300530: '800300529-imperial-antriebsmodulfertigung-map-v1.png',
  800300531: '800300531-rebel-protonentorpedo-fabrik-map-v1.png',
  800300532: '800300531-rebel-protonentorpedo-fabrik-map-v1.png',
  800300533: '800300533-imperial-protonentorpedo-fabrik-map-v1.png',
  800300534: '800300533-imperial-protonentorpedo-fabrik-map-v1.png',
  800300535: '800300535-rebel-kommandozentrale-map-v1.png',
  800300536: '800300535-rebel-kommandozentrale-map-v1.png',
  800300537: '800300537-imperial-kommandozentrale-map-v1.png',
  800300538: '800300537-imperial-kommandozentrale-map-v1.png',
  800300539: '800300539-rebel-waffenmodulfabrik-map-v2.png',
  800300540: '800300539-rebel-waffenmodulfabrik-map-v2.png',
  800300541: '800300541-imperial-waffenmodulfabrik-map-v2.png',
  800300542: '800300541-imperial-waffenmodulfabrik-map-v2.png',
  800300543: '800300543-rebel-schildmodulfabrik-map-v2.png',
  800300544: '800300543-rebel-schildmodulfabrik-map-v2.png',
  800300545: '800300545-imperial-schildmodulfabrik-map-v2.png',
  800300546: '800300545-imperial-schildmodulfabrik-map-v2.png',
  800300547: '800300547-rebel-antriebsmodulfabrik-map-v2.png',
  800300548: '800300547-rebel-antriebsmodulfabrik-map-v2.png',
  800300549: '800300549-imperial-antriebsmodulfabrik-map-v2.png',
  800300550: '800300549-imperial-antriebsmodulfabrik-map-v2.png',
  800300551: '800300551-waffenmodulkomplex.png',
  800300553: '800300551-waffenmodulkomplex.png',
  800300555: '800300555-schildmodulkomplex.png',
  800300557: '800300555-schildmodulkomplex.png',
  800300559: '800300559-antriebsmodulkomplex.png',
  800300561: '800300559-antriebsmodulkomplex.png',
  800300563: '800300563-rebel-produktionshalle-map-v2.png',
  800300564: '800300563-rebel-produktionshalle-map-v2.png',
  800300565: '800300565-imperial-produktionshalle-map-v2.png',
  800300566: '800300565-imperial-produktionshalle-map-v2.png',
  800300567: '800300567-rebel-werftkomplex-map-v1.png',
  800300568: '800300567-rebel-werftkomplex-map-v1.png',
  800300569: '800300569-imperial-werftkomplex-map-v1.png',
  800300570: '800300569-imperial-werftkomplex-map-v1.png',
  800300571: '800300571-rebel-jaegerwerft-map-v1.png',
  800300572: '800300571-rebel-jaegerwerft-map-v1.png',
  800300573: '800300573-imperial-jaegerwerft-map-v1.png',
  800300574: '800300573-imperial-jaegerwerft-map-v1.png',
  800300575: '800300575-rebel-fregattenwerft-map-v1.png',
  800300576: '800300575-rebel-fregattenwerft-map-v1.png',
  800300577: '800300577-imperial-fregattenwerft-map-v1.png',
  800300578: '800300577-imperial-fregattenwerft-map-v1.png',
  800300579: '800300579-rebel-korvetten-werft-map-v2.png',
  800300580: '800300579-rebel-korvetten-werft-map-v2.png',
  800300581: '800300581-imperial-korvetten-werft-map-v2.png',
  800300582: '800300581-imperial-korvetten-werft-map-v2.png',
  800300583: '800300583-mc-kreuzer-werft.png',
  800300585: '800300583-mc-kreuzer-werft.png',
  800300587: '800300587-kreuzer-werft.png',
  800300589: '800300587-kreuzer-werft.png',
  800300591: '800300591-reparaturstation.png',
  800300593: '800300591-reparaturstation.png',
  800300595: '800300595-technologie-komplex.png',
  800300597: '800300595-technologie-komplex.png',
  800300599: '800300599-rebel-frachtkontainer-depot-map-v2.png',
  800300601: '800300601-imperial-frachtkontainer-depot-map-v2.png',
  800300603: '800300603-rebel-plasma-extraktor-map-v2.png',
  800300604: '800300603-rebel-plasma-extraktor-map-v2.png',
  800300605: '800300603-rebel-plasma-extraktor-map-v2.png',
  800300606: '800300603-rebel-plasma-extraktor-map-v2.png',
  800300607: '800300607-imperial-plasma-extraktor-map-v2.png',
  800300608: '800300607-imperial-plasma-extraktor-map-v2.png',
  800300609: '800300607-imperial-plasma-extraktor-map-v2.png',
  800300610: '800300607-imperial-plasma-extraktor-map-v2.png',
  800300611: '800300611-untergrundlift-oben.png',
  800300619: '800300611-untergrundlift-oben.png',
  800300627: '800300627-untergrundlift-unten.png',
  800300628: '800300627-untergrundlift-unten.png',
  800300671: '800300671-geothermalkraftwerk.png',
  800300672: '800300671-geothermalkraftwerk.png',
  800300001: '800300001-deflektorschild-generator.png',
  800300002: '800300001-deflektorschild-generator.png',
  800300003: '800300003-schildbatterie.png',
  800300004: '800300003-schildbatterie.png',
  800300005: '800300005-orbitale-ionenkanonen-batterie.png',
  800300006: '800300006-orbitale-turbolaser-batterie.png',
  800300007: '800300007-orbitales-torpedogeschutz.png',
  800300008: '800300007-orbitales-torpedogeschutz.png',
  800300009: '800300009-punkt-abwehrsystem.png',
  800300010: '800300009-punkt-abwehrsystem.png',
  800300011: '800300011-hyperraum-teleskop.png',
  800300012: '800300011-hyperraum-teleskop.png',
};

// Gebäude ohne eigene Grafik zeigen eine Platzhalter-Grafik mit ihrem Namen
// (assets/buildings/generated/platzhalter-*.png). Der Platzhalter hat Vorrang vor
// Sprite- und Gelände-Grafiken.
const PLACEHOLDER_BUILDING_FILES: Record<number, string> = {};
const PLACEHOLDER_BUILDINGS: ReadonlyArray<[string, readonly number[]]> = [
  ['platzhalter-klimakontrollstation.png', [800300151, 800300152, 800300153, 800300154]],
];
for (const [file, ids] of PLACEHOLDER_BUILDINGS) {
  for (const id of ids) PLACEHOLDER_BUILDING_FILES[id] = file;
}

// Nahrungsgebäude (alle Farmstufen): eigener Grafiksatz in
// assets/generated/swu-nahrung-v1/sprites/<Datei>-tag|nacht.png. Er hat Vorrang vor
// den älteren Sprite- und Gelände-Grafiken; nur unter Wasser (deepwater) bleibt die
// Gelände-Variante, wo es eine gibt. 2311/2511 sind STU-Doubletten ohne Felder und
// zeigen vorerst die Grafik der Basisvariante 2301/2501.
const FOOD_BUILDING_FILES: Record<number, string> = {};
const FOOD_BUILDINGS: ReadonlyArray<[string, readonly number[]]> = [
  ['800300105-default', [800300105, 800300106, 800300107]],
  ['800300108', [800300108, 800300109, 800300110]],
  ['800300111-water', [800300111, 800300112, 800300113]],
  ['800300114-water', [800300114, 800300115, 800300116]],
  ['800300117-default', [800300117, 800300118, 800300119]],
  ['800300120-default', [800300120, 800300121, 800300122]],
  ['800300135', [800300135, 800300136, 800300137, 800300155, 800300156, 800300157]],
  ['800300138', [800300138, 800300139, 800300140, 800300158, 800300159, 800300160]],
  ['800300141-default', [800300141, 800300142, 800300143]],
  ['800300144-water', [800300144, 800300145, 800300146]],
  ['800300161-default', [800300161, 800300162, 800300163]],
  ['800300164', [800300164, 800300165, 800300166]],
  ['800300179-default', [800300179, 800300180, 800300181, 800300195, 800300196, 800300197]],
  ['800300182', [800300182, 800300183, 800300184, 800300198, 800300199, 800300200]],
  ['800300185-water', [800300185, 800300186, 800300187]],
  ['800300188-water', [800300188, 800300189, 800300190]],
  ['800300201-default', [800300201, 800300202, 800300203]],
  ['800300204', [800300204, 800300205, 800300206]],
  ['800300241', [800300241, 800300242, 800300243]],
  ['800300244', [800300244, 800300245, 800300246]],
  ['800300247', [800300247, 800300248, 800300249]],
  ['800300250-water', [800300250, 800300251, 800300252]],
  ['800300253-default', [800300253, 800300254, 800300255]],
  ['800300256', [800300256, 800300257, 800300258]],
];
for (const [file, ids] of FOOD_BUILDINGS) {
  for (const id of ids) FOOD_BUILDING_FILES[id] = file;
}

/** True for buildings whose art is fixed (food set or name placeholder), not taken from the sprite/terrain registry. */
export function hasFixedBuildingImage(buildingId: number): boolean {
  return buildingId in FOOD_BUILDING_FILES || buildingId in PLACEHOLDER_BUILDING_FILES;
}

// Sondererz-Linien A-E: Erz -> Zwischenprodukt -> Endprodukt (Waren-IDs aus stu-commodity-map.yaml).
const ORE_COMMODITY_FILES: Record<number, string> = {
  800000206: 'SEA1', 800000330: 'SEA2', 800000340: 'SEA3',
  800000210: 'SEB1', 800000331: 'SEB2', 800000339: 'SEB3',
  800000219: 'SEC1', 800000332: 'SEC2', 800000341: 'SEC3',
  800000220: 'SED1', 800000333: 'SED2', 800000337: 'SED3',
  800000240: 'SEE1', 800000334: 'SEE2', 800000342: 'SEE3',
};

/** Trümmerfeld (Wrack) auf Karte und Sensor. */
export const WRECK_IMAGE = `${ASSET_BASE}/ships/debris.png`;

export function commodityImage(commodityId: number): string {
  const oreFile = ORE_COMMODITY_FILES[commodityId];
  if (oreFile) return `${ASSET_BASE}/commodities/ore/${oreFile}.png`;
  // STU icons for now; own SWU commodity art comes later (generated files stay in assets/commodities/generated).
  return `${ASSET_BASE}/commodities/${commodityId}.png`;
}

// Modules with their own ship art (Bauplan, modules on the ship); the plain commodity icon stays for storage and production.
const SHIP_MODULE_COMMODITY_IDS = new Set([
  800000200, 800000201, 800000202, 800000203, 800000204, 800000205, // Astromechdroide
  800000098, 800000099, 800000100, 800000101, 800000102, 800000103, // Sensor
  800000072, 800000073, 800000074, 800000075, 800000076, 800000077, // Sublicht-Ionenantrieb
  800000080, 800000081, 800000082, 800000083, 800000084, 800000085, // Imperialer Zwillings-Ionenantrieb
  800000072, 800000073, 800000074, 800000075, 800000076, 800000077, // Sublicht-Ionenantrieb
  800000080, 800000081, 800000082, 800000083, 800000084, 800000085, // Imperialer Zwillings-Ionenantrieb
  800000086, 800000087, 800000088, 800000089, 800000090, 800000091, // Hypermaterie-Reaktor
  800000092, 800000093, 800000094, 800000095, 800000096, 800000097, // Allianz-Hypermaterie-Reaktor
]);

export function shipModuleImage(commodityId: number): string {
  if (SHIP_MODULE_COMMODITY_IDS.has(commodityId)) return `${ASSET_BASE}/commodities/ship/${commodityId}.png`;
  return commodityImage(commodityId);
}

/** Explicit artwork keys for ore buildings. */
const ORE_BUILDING_SPRITES: Record<number, string> = {
  "800300049": "SEA1L",
  "800300050": "SEA1L",
  "800300051": "SEA1L",
  "800300052": "SEA1L",
  "800300053": "SEA1L",
  "800300054": "SEA1L",
  "800300055": "SEB1L",
  "800300056": "SEB1L",
  "800300057": "SEB1L",
  "800300058": "SEB1L",
  "800300059": "SEB1L",
  "800300060": "SEB1L",
  "800300061": "SEC1L",
  "800300062": "SEC1L",
  "800300063": "SEC1L",
  "800300064": "SEC1L",
  "800300065": "SEC1L",
  "800300066": "SEC1L",
  "800300067": "SED1L",
  "800300068": "SED1L",
  "800300069": "SED1L",
  "800300070": "SED1L",
  "800300071": "SED1L",
  "800300072": "SED1L",
  "800300073": "SEE1L",
  "800300074": "SEE1L",
  "800300075": "SEE1L",
  "800300076": "SEE1L",
  "800300077": "SEE1L",
  "800300078": "SEE1L",
  "800300083": "SEA1U",
  "800300084": "SEA1U",
  "800300085": "SEB1U",
  "800300086": "SEB1U",
  "800300087": "SEC1U",
  "800300088": "SEC1U",
  "800300089": "SED1U",
  "800300090": "SED1U",
  "800300091": "SEE1U",
  "800300092": "SEE1U",
  "800300095": "SEA1O",
  "800300096": "SEA1O",
  "800300097": "SEB1O",
  "800300098": "SEB1O",
  "800300099": "SEC1O",
  "800300100": "SEC1O",
  "800300101": "SED1O",
  "800300102": "SED1O",
  "800300103": "SEE1O",
  "800300104": "SEE1O",
  "800300207": "SEA2L",
  "800300208": "SEA2L",
  "800300209": "SEA2L",
  "800300210": "SEA2L",
  "800300211": "SEA2L",
  "800300212": "SEA2L",
  "800300213": "SEB2L",
  "800300214": "SEB2L",
  "800300215": "SEB2L",
  "800300216": "SEB2L",
  "800300217": "SEB2L",
  "800300218": "SEB2L",
  "800300219": "SEC2L",
  "800300220": "SEC2L",
  "800300221": "SEC2L",
  "800300222": "SEC2L",
  "800300223": "SEC2L",
  "800300224": "SEC2L",
  "800300225": "SED2L",
  "800300226": "SED2L",
  "800300227": "SED2L",
  "800300228": "SED2L",
  "800300229": "SED2L",
  "800300230": "SED2L",
  "800300231": "SEE2L",
  "800300232": "SEE2L",
  "800300233": "SEE2L",
  "800300234": "SEE2L",
  "800300235": "SEE2L",
  "800300236": "SEE2L",
  "800300311": "SEA3L",
  "800300312": "SEA3L",
  "800300313": "SEA3L",
  "800300314": "SEA3L",
  "800300315": "SEA3L",
  "800300316": "SEA3L",
  "800300317": "SEB3L",
  "800300318": "SEB3L",
  "800300319": "SEB3L",
  "800300320": "SEB3L",
  "800300321": "SEB3L",
  "800300322": "SEB3L",
  "800300323": "SEC3L",
  "800300324": "SEC3L",
  "800300325": "SEC3L",
  "800300326": "SEC3L",
  "800300327": "SEC3L",
  "800300328": "SEC3L",
  "800300329": "SED3L",
  "800300330": "SED3L",
  "800300331": "SED3L",
  "800300332": "SED3L",
  "800300333": "SED3L",
  "800300334": "SED3L",
  "800300335": "SEE3L",
  "800300336": "SEE3L",
  "800300337": "SEE3L",
  "800300338": "SEE3L",
  "800300339": "SEE3L",
  "800300340": "SEE3L"
};

function oreBuildingFile(buildingId: number, timeState: 'day' | 'night'): string | null {
  const sprite = ORE_BUILDING_SPRITES[buildingId];
  return sprite ? `${timeState === 'night' ? 'n' : 't'}${sprite}.png` : null;
}

export function buildingImage(
  buildingId: number,
  timeState: 'day' | 'night' = 'day',
  context?: BuildingArtContext,
): string {
  const placeholder = PLACEHOLDER_BUILDING_FILES[buildingId];
  if (placeholder) return `${ASSET_BASE}/buildings/generated/${placeholder}`;
  const variant = timeState === 'night' ? 'nacht' : 'tag';
  const foodFile = FOOD_BUILDING_FILES[buildingId];
  if (foodFile) {
    const underwater =
      context && classifyBuildingArtEnvironment(context) === 'deepwater'
        ? resolveTerrainBuildingArt(foodFile.match(/^\d+/)?.[0] ?? foodFile, context)
        : null;
    if (underwater?.includes('-deepwater'))
      return `${ASSET_BASE}/${underwater}-${variant}.png`;
    return `${ASSET_BASE}/generated/swu-nahrung-v1/sprites/${foodFile}-${variant}.png`;
  }
  const spriteBase = `${ASSET_BASE}/generated/swu-fz1-refresh/sprites`;
  const oreFile = oreBuildingFile(buildingId, timeState);
  const generatedFile = GENERATED_BUILDING_FILES[buildingId];
  const art = FZ1_BUILDING_ART[generatedFile ?? `${buildingId}.png`];
  const buildingKey = oreFile?.slice(1, -4) ?? art?.sprite ?? String(buildingId);
  const terrainArt = resolveTerrainBuildingArt(buildingKey, context);
  if (terrainArt) return `${ASSET_BASE}/${terrainArt}-${variant}.png`;

  if (oreFile) return `${spriteBase}/${oreFile.slice(1, -4)}-${variant}.png`;

  if (art) {
    const base = art.refreshed
      ? `${ASSET_BASE}/generated/swu-fz1-bestand-refresh/sprites`
      : spriteBase;
    return `${base}/${art.sprite}-${variant}.png`;
  }

  return generatedFile
    ? `${ASSET_BASE}/buildings/generated/${generatedFile}`
    : `${ASSET_BASE}/buildings/${buildingId}.png`;
}

export function colonyFieldTileImage(
  tileId: number | string,
  timeState: 'day' | 'night' = 'day',
): string {
  // Alte STU-Felder haben rein numerische IDs (generated/fields). SWU-Codes
  // (z.B. "A540", "OU1A", "U101") liegen in generated/SWUfields, dort mit
  // Praefix t (Tag) / n (Nacht); Untergrund-Codes (U...) ohne Praefix.
  const id = String(tileId);
  if (/^\d+$/.test(id)) {
    // STU-Asteroidenklassen (701-718) erzeugen 6-stellige Kachel-IDs
    // (Klasse*1000 + n*10, z.B. 718080); die Dateien heissen ohne die
    // letzte Null (71808.png).
    const file = timeState === 'night' ? `n${id}` : id;
    return `${ASSET_BASE}/generated/fields/${file}.png`;
  }
  const prefix = id.startsWith('U') ? '' : timeState === 'night' ? 'n' : 't';
  return `${ASSET_BASE}/generated/SWUfields/${prefix}${id}.png`;
}

/** Kuppel-Overlay (150x150, transparent) fuer geraeumte Krater-Kacheln. */
export function colonyDomeImage(tileId: string): string {
  return `${ASSET_BASE}/generated/SWUdomes/${tileId}.png`;
}

export function researchImage(techId: number): string {
  return `${ASSET_BASE}/research/${techId}.png`;
}

/**
 * Map icon of an anomaly type, e.g. `map/anomalies/subspace_ellipse.png`.
 * Images are taken from STU `anomalies/<id>.png`; callers fall back when one is missing.
 */
export function anomalyImage(type: string): string {
  return `${ASSET_BASE}/map/anomalies/${type.toLowerCase()}.png`;
}

export function spaceBackgroundTile(cx: number, cy: number): string {
  const row = String((Math.abs(cy) % 40) + 1).padStart(2, '0');
  const col = String((Math.abs(cx) % 40) + 1).padStart(2, '0');
  return `${ASSET_BASE}/map/starmap/${row}${col}.png`;
}

export function galaxyMapBackground(): string {
  return `${ASSET_BASE}/map/galactic-star-map-background-stronger-spirals.png`;
}

const STAR_WARS_MARKER_CLASS_BY_KEY: Record<string, number> = {
  // Icon class IDs use STU celestial classes: M=201, L=203, O=205,
  // H desert=213, P ice=215, X volcanic=217, G swamp/tundra=219,
  // D rock/moon=231, gas giant I/J=261/361, asteroid=701.
  aargau: 800800001,
  'abregado-rae': 800800001,
  aeneid: 800800044,
  'ahch-to': 800800003,
  alderaan: 800800001,
  alsakan: 800800001,
  anaxes: 800800001,
  anoat: 800800006,
  atollon: 800800007,
  balmorra: 800800006,
  bastion: 800800006,
  batuu: 800800006,
  bespin: 800800015,
  bogano: 800800002,
  bonadan: 800800001,
  boonta: 800800007,
  bothawui: 800800001,
  bracca: 800800044,
  brentaal: 800800001,
  byss: 800800013,
  cantonica: 800800001,
  carida: 800800006,
  'cato-neimoidia': 800800001,
  cerea: 800800002,
  chandrila: 800800001,
  christophsis: 800800006,
  circumtore: 800800007,
  commenor: 800800001,
  'concord-dawn': 800800006,
  corellia: 800800001,
  coruscant: 800800001,
  crait: 800800008,
  csilla: 800800008,
  'd-qar': 800800003,
  dagobah: 800800011,
  daiyu: 800800001,
  dantooine: 800800002,
  dathomir: 800800011,
  denon: 800800001,
  'dromund-kaas': 800800010,
  duro: 800800001,
  dxun: 800800030,
  'empress-teta': 800800001,
  endor: 800800002,
  eriadu: 800800006,
  exegol: 800800013,
  felucia: 800800002,
  ferrix: 800800006,
  florrum: 800800007,
  fondor: 800800001,
  formos: 800800044,
  garel: 800800001,
  geonosis: 800800007,
  hoth: 800800008,
  'hosnian-prime': 800800001,
  ilum: 800800008,
  iridonia: 800800006,
  ithor: 800800002,
  jakku: 800800007,
  jedha: 800800007,
  kamino: 800800003,
  kashyyyk: 800800002,
  kessel: 800800044,
  'kef-bir': 800800003,
  kijimi: 800800008,
  korriban: 800800007,
  krownest: 800800008,
  kuat: 800800001,
  'lah-mu': 800800002,
  lannik: 800800006,
  lothal: 800800001,
  malachor: 800800010,
  malastare: 800800006,
  mandalore: 800800006,
  manaan: 800800003,
  mimban: 800800011,
  'mon-cala': 800800003,
  moraband: 800800007,
  muunilinst: 800800001,
  mustafar: 800800010,
  mygeeto: 800800008,
  naboo: 800800001,
  'nal-hutta': 800800011,
  'nar-shaddaa': 800800001,
  neimoidia: 800800001,
  nevarro: 800800007,
  niamos: 800800003,
  'obroa-skai': 800800001,
  onderon: 800800002,
  'ord-mantell': 800800006,
  'ord-radama': 800800010,
  pasaana: 800800007,
  peridea: 800800013,
  'polis-massa': 800800014,
  ralltiir: 800800001,
  raxus: 800800006,
  'raxus-prime': 800800044,
  rendili: 800800001,
  rishi: 800800003,
  rodia: 800800002,
  ruusan: 800800006,
  ryloth: 800800007,
  saleucami: 800800007,
  savareen: 800800007,
  scarif: 800800003,
  seatos: 800800003,
  serenno: 800800001,
  sleheyron: 800800007,
  'sluis-van': 800800001,
  sullust: 800800010,
  takodana: 800800002,
  taris: 800800001,
  tatooine: 800800007,
  teth: 800800002,
  teyr: 800800001,
  toydaria: 800800011,
  tython: 800800001,
  utapau: 800800014,
  varl: 800800007,
  'yag-dhul': 800800001,
  yavin: 800800002,
  zeffo: 800800006,
};

export function systemTypeImage(systemTypeId: number): string {
  return `${ASSET_BASE}/map/systemtypes/${systemTypeId}.png`;
}

export function starWarsMarkerImage(
  landmarkKey: string | null | undefined,
  fallbackSystemTypeId: number,
): string {
  const normalizedKey = landmarkKey?.replace(/^atlas:/, '') ?? '';
  const classId = STAR_WARS_MARKER_CLASS_BY_KEY[normalizedKey];
  return classId
    ? planetThumbnail(classId)
    : systemTypeImage(fallbackSystemTypeId);
}

export function starTileImage(fieldTypeId: number): string {
  return `${ASSET_BASE}/map/${fieldTypeId}.png`;
}
