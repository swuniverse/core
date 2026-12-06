/**
 * Reine Logik des Hutten-Auftrags: Ziehung, Fundorte, Jäger-Wellen, Belohnung, Frist.
 * Keine Datenbank- und keine Nest-Abhängigkeit; Zufall wird als Funktion `() => [0, 1)` übergeben.
 */
import {
  type HuttenMissionDef,
  type HuttenReward,
} from './hutten-daily.pool';

export type Random = () => number;

export const DRAW_HOUR = 3;
export const DRAW_TIMEZONE = 'Europe/Berlin';

/** Zufällige Ganzzahl in [min, max], beide inklusive. */
export function rollInt(min: number, max: number, random: Random): number {
  if (max < min) throw new RangeError(`max ${max} < min ${min}`);
  return min + Math.floor(random() * (max - min + 1));
}

/** Ziehung aus dem Pool, jeder Eintrag gleich wahrscheinlich. */
export function pickDailyMission(
  pool: ReadonlyArray<HuttenMissionDef>,
  random: Random,
): HuttenMissionDef {
  if (pool.length === 0) throw new Error('Hutten_daily_Pool ist leer');
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export interface SpawnField {
  /** `system`: Feld in einem Sternsystem; `hyperspace`: Feld im Hyperraum. */
  space: 'system' | 'hyperspace';
  hasTradePost: boolean;
  hasStation: boolean;
  hasPlayerColony: boolean;
  /** Sonnenfeld (nur im System relevant). */
  isSun: boolean;
}

/**
 * Hyperraum: jedes Feld außer Handelsposten und Feldern mit Raumstation.
 * System: jedes Feld, solange keine Spielerkolonie darunter liegt und es kein Sonnenfeld ist.
 */
export function isEligibleSpawnField(field: SpawnField): boolean {
  if (field.space === 'system') return !field.hasPlayerColony && !field.isSun;
  return !field.hasTradePost && !field.hasStation;
}

/** `count` verschiedene Einträge zufällig aus `candidates` (ohne Zurücklegen). */
export function pickDistinct<T>(
  candidates: ReadonlyArray<T>,
  count: number,
  random: Random,
): T[] {
  if (count > candidates.length)
    throw new RangeError(
      `Nur ${candidates.length} Kandidaten für ${count} Felder`,
    );
  const pool = [...candidates];
  const picked: T[] = [];
  for (let i = 0; i < count; i += 1) {
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    picked.push(pool.splice(index, 1)[0]);
  }
  return picked;
}

/**
 * Verteilt `total` Jäger auf Wellen. Jede Welle ist höchstens `maxConcurrent` stark und höchstens halb so
 * groß wie die Gesamtzahl (bei `total >= 2` sind es also mindestens zwei Wellen).
 * `alreadyActive` sind Jäger, die gleichzeitig schon existieren (z. B. Schutzjäger).
 */
export function planChaserWaves(
  total: number,
  maxConcurrent: number,
  random: Random,
  alreadyActive = 0,
): number[] {
  const room = maxConcurrent - alreadyActive;
  if (total > 0 && room < 1)
    throw new RangeError('Kein Platz für weitere Jäger');
  const waves: number[] = [];
  let remaining = total;
  const cap = Math.max(1, Math.min(room, Math.ceil(total / 2)));
  while (remaining > 0) {
    const size = rollInt(1, Math.min(cap, remaining), random);
    waves.push(size);
    remaining -= size;
  }
  return waves;
}

/** Belohnung; bei Aufträgen mit Etappen (Notsignal) nach Zahl der Etappen. */
export function resolveReward(
  mission: HuttenMissionDef,
  stages?: number,
): HuttenReward {
  if (stages != null && mission.rewardByStages) {
    const tier = mission.rewardByStages[stages];
    if (!tier)
      throw new RangeError(
        `${mission.key}: keine Belohnung für ${stages} Etappen`,
      );
    return tier;
  }
  return mission.reward;
}

const credits = (n: number) => (n === 1 ? '1 Credit' : `${n} Credits`);

/** Gelber Effekttext des Popups (Zeilen). */
export function formatEffectLines(
  mission: HuttenMissionDef,
  stages?: number,
): string[] {
  const reward = resolveReward(mission, stages);
  const gain =
    reward.prestige > 0
      ? `${credits(reward.credits)} und ${reward.prestige} Ansehen`
      : credits(reward.credits);
  const hint = `${mission.difficulty} Mission, zur Erfüllung wird ein ${mission.shipHint} benötigt.`;
  const failure = `Bei Scheitern: ${mission.failurePrestige} Ansehen`;
  if (mission.rewardByStages && stages == null) {
    // Die Etappen stehen erst bei der Annahme fest: bis dahin die kleinste Stufe.
    const lowest = Object.values(mission.rewardByStages).reduce((a, b) =>
      a.credits + a.prestige <= b.credits + b.prestige ? a : b,
    );
    const from = lowest.prestige > 0
      ? `${credits(lowest.credits)} und ${lowest.prestige} Ansehen`
      : credits(lowest.credits);
    return [hint, `Bei Erfolg: ab ${from}`, failure];
  }
  return [hint, `Bei Erfolg: ${gain}`, failure];
}

/** Sektor in die Beschreibung einsetzen. */
export function formatDescription(
  mission: HuttenMissionDef,
  sectorLabel: string,
): string {
  return mission.description.replaceAll('{sector}', sectorLabel);
}

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { hour: get('hour'), minute: get('minute') };
}

/**
 * Nächster Zeitpunkt nach `now`, an dem es `hour`:00 in `timeZone` ist (die Ziehung, 03:00 Berlin).
 * Läuft in Minutenschritten über höchstens 25 Stunden, damit Sommer-/Winterzeit stimmt.
 */
export function nextDrawAfter(
  now: Date,
  hour = DRAW_HOUR,
  timeZone = DRAW_TIMEZONE,
): Date {
  const start = new Date(Math.floor(now.getTime() / 60_000) * 60_000 + 60_000);
  for (let i = 0; i <= 25 * 60; i += 1) {
    const candidate = new Date(start.getTime() + i * 60_000);
    const { hour: h, minute } = zonedParts(candidate, timeZone);
    if (h === hour && minute === 0) return candidate;
  }
  throw new Error('Keine Ziehung innerhalb von 25 Stunden gefunden');
}

/** Restzeit bis zur nächsten Ziehung in Millisekunden (für den Header-Countdown). */
export function remainingMs(now: Date): number {
  return nextDrawAfter(now).getTime() - now.getTime();
}
