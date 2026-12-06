/**
 * Der Hutten-Auftrag ist ein **sekundäres** Event: Solange ein primäres Saison-Event läuft (Lebenstag/
 * Weihnachten, Ostern), wird kein neuer Auftrag gezogen.
 *
 * Die Zeiträume spiegeln `SeasonalAnomalyService.checkForCreation` (anomaly/seasonal-anomaly.service.ts):
 * - LIFE_DAY_GIFT (Weihnachten): 1. Dezember (inklusive) bis 25. Dezember (exklusive)
 * - SPRING_CAPSULE (Ostern): Ostersonntag (inklusive) für 7 Tage (exklusive)
 * Bei der Server-Integration sollte der Zeitraum aus einer gemeinsamen Quelle kommen, nicht doppelt stehen.
 */
import { addDays, berlinDay, easterSunday } from '../anomaly/seasonal-calendar';

export type PrimaryEventKey = 'LIFE_DAY_GIFT' | 'SPRING_CAPSULE';

export interface PrimaryEventWindow {
  key: PrimaryEventKey;
  /** Erster Tag (Berlin, `YYYY-MM-DD`), inklusive. */
  opensOn: string;
  /** Erster Tag nach dem Event, exklusive. */
  expiresOn: string;
}

export function primaryEventWindows(year: number): PrimaryEventWindow[] {
  const easter = easterSunday(year);
  return [
    { key: 'LIFE_DAY_GIFT', opensOn: `${year}-12-01`, expiresOn: `${year}-12-25` },
    { key: 'SPRING_CAPSULE', opensOn: easter, expiresOn: addDays(easter, 7) },
  ];
}

/**
 * Das primäre Event, das an diesem Berlin-Tag läuft, sonst `null`.
 * `seasonalEnabled` entspricht `SEASONAL_ANOMALIES_ENABLED !== 'false'`: Sind die Saison-Events
 * abgeschaltet, blockieren sie den Hutten-Auftrag nicht.
 */
export function activePrimaryEvent(
  now: Date,
  seasonalEnabled = true,
): PrimaryEventKey | null {
  if (!seasonalEnabled) return null;
  const today = berlinDay(now);
  const year = Number(today.slice(0, 4));
  const hit = primaryEventWindows(year).find(
    (window) => today >= window.opensOn && today < window.expiresOn,
  );
  return hit?.key ?? null;
}

/** Ob zur Ziehung `now` ein neuer Hutten-Auftrag gezogen werden darf. */
export function mayDrawHuttenMission(
  now: Date,
  seasonalEnabled = true,
): boolean {
  return activePrimaryEvent(now, seasonalEnabled) === null;
}
