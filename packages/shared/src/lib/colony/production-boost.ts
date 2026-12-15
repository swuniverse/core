/**
 * Degressiver Start-Produktionsboost.
 *
 * - Start: Account-Gründung; Accounts, die vor dem Einführungstag existierten, starten am Einführungstag.
 * - 100 Tage Faktor 3, danach alle 10 Tage -0,1, bis Faktor 1 erreicht ist (ab Tag 290).
 * - Geboostet wird der Durchsatz (Ressourcen-Input und -Output) der Gebäude der Doonium-,
 *   Kunststoff- und Durastahl-Kette. Energie und Vorkommen bleiben unverändert.
 * - Ergebnisse sind ganzzahlig: je Kolonie werden die geboosteten Zeilen einer Ware getrennt nach
 *   Erzeugung und Verbrauch summiert und dann einmal betragsmäßig aufgerundet, damit
 *   ausgeglichene Ketten (z. B. 3 Phrik-Minen → 2 Phrik-Raffinerien) auch mit Boost aufgehen.
 * - Startforschungen, die in Doonium, Kunststoff oder Durastahl-Legierung bezahlt werden,
 *   kosten während des Boosts das Dreifache (fester Aufschlag, Hypermaterie ausgenommen).
 *
 * Tage zählen nach Kalendertagen in Europe/Berlin (Stufenwechsel um Mitternacht).
 * Wird der Boost entfernt, reicht es, PRODUCTION_BOOST_ENABLED auf false zu setzen.
 */
export const PRODUCTION_BOOST_ENABLED = true;

/** Einführungstag (Kalendertag Europe/Berlin, YYYY-MM-DD). */
export const PRODUCTION_BOOST_LAUNCH_DATE = '2026-12-07';

/** Faktoren in Zehnteln, damit keine Gleitkommafehler entstehen. */
const INITIAL_FACTOR_TENTHS = 30;
const FINAL_FACTOR_TENTHS = 10;
const FULL_DAYS = 100;
const STEP_DAYS = 10;
const STEP_TENTHS = 1;
const STEP_COUNT = (INITIAL_FACTOR_TENTHS - FINAL_FACTOR_TENTHS) / STEP_TENTHS;
/** Erster Tag mit Faktor 1 (Tag 290). */
export const PRODUCTION_BOOST_TOTAL_DAYS = FULL_DAYS + (STEP_COUNT - 1) * STEP_DAYS;

/**
 * Waren, deren Erzeuger geboostet werden: Doonium, Chemikalien, Kunststoff,
 * Phrik-Erz, Phrik, Durastahl-Legierung.
 */
export const PRODUCTION_BOOST_COMMODITY_IDS: ReadonlySet<number> = new Set([800000276, 800000336, 800000343, 800000146, 800000277, 800000284]);

/** Forschungs-Bezahlwaren mit Aufschlag: Doonium, Kunststoff, Durastahl-Legierung. */
export const PRODUCTION_BOOST_RESEARCH_COMMODITY_IDS: ReadonlySet<number> = new Set([800000276, 800000343, 800000284]);
export const PRODUCTION_BOOST_RESEARCH_MULTIPLIER = 3;

export interface ProductionBoostState {
  /** Aktueller Faktor, z. B. 2.4. */
  factor: number;
  /** Faktor ab der nächsten Stufe, null wenn der Boost endet bzw. beendet ist. */
  nextFactor: number | null;
  /** Kalendertag (YYYY-MM-DD) der nächsten Stufe, null wenn keine mehr folgt. */
  nextStepDate: string | null;
  /** Kalendertag (YYYY-MM-DD), ab dem Faktor 1 gilt. */
  endDate: string;
  /** Kalendertag (YYYY-MM-DD), an dem der Boost begann. */
  startDate: string;
  active: boolean;
}

const BERLIN_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Kalendertag in Europe/Berlin als YYYY-MM-DD. */
export function toBerlinDate(date: Date): string {
  return BERLIN_DATE.format(date);
}

function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function fromDayNumber(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Boost-Start eines Accounts: der spätere aus Gründungstag und Einführungstag. */
export function productionBoostStartDate(accountCreatedAt: Date | string): string {
  const created = toBerlinDate(new Date(accountCreatedAt));
  return created > PRODUCTION_BOOST_LAUNCH_DATE ? created : PRODUCTION_BOOST_LAUNCH_DATE;
}

function factorTenthsForDay(day: number): number {
  if (day < FULL_DAYS) return INITIAL_FACTOR_TENTHS;
  const steps = Math.floor((day - FULL_DAYS) / STEP_DAYS) + 1;
  return Math.max(FINAL_FACTOR_TENTHS, INITIAL_FACTOR_TENTHS - steps * STEP_TENTHS);
}

/** Boost-Zustand eines Accounts zum Zeitpunkt now; null wenn kein Boost (mehr) gilt. */
export function getProductionBoostState(
  accountCreatedAt: Date | string | null | undefined,
  now: Date = new Date(),
): ProductionBoostState | null {
  if (!PRODUCTION_BOOST_ENABLED || accountCreatedAt == null) return null;
  const startDate = productionBoostStartDate(accountCreatedAt);
  const startDay = dayNumber(startDate);
  const day = dayNumber(toBerlinDate(now)) - startDay;
  if (day < 0) return null;
  const tenths = factorTenthsForDay(day);
  if (tenths <= FINAL_FACTOR_TENTHS) return null;
  const nextStepDay = day < FULL_DAYS
    ? FULL_DAYS
    : FULL_DAYS + (Math.floor((day - FULL_DAYS) / STEP_DAYS) + 1) * STEP_DAYS;
  const nextTenths = factorTenthsForDay(nextStepDay);
  return {
    factor: tenths / 10,
    nextFactor: nextTenths / 10,
    nextStepDate: fromDayNumber(startDay + nextStepDay),
    endDate: fromDayNumber(startDay + PRODUCTION_BOOST_TOTAL_DAYS),
    startDate,
    active: true,
  };
}

/** True, wenn das Gebäude mindestens eine geboostete Ware erzeugt. */
export function isProductionBoostedBuilding(
  production: ReadonlyArray<{ commodityId: number; amount: number }>,
): boolean {
  return production.some(
    (line) => line.amount > 0 && PRODUCTION_BOOST_COMMODITY_IDS.has(line.commodityId),
  );
}

/** Geboosteter Wert einer Produktionszeile: Betrag × Faktor, betragsmäßig aufgerundet. */
export function applyProductionBoost(amount: number, factor: number): number {
  if (factor <= 1 || amount === 0) return amount;
  // Rundungsrauschen (z. B. 3 × 1.1 = 3.3000000000000003) vor dem Aufrunden abschneiden.
  const scaled = Math.round(Math.abs(amount) * factor * 1e6) / 1e6;
  return Math.sign(amount) * Math.ceil(scaled);
}

/** Forschungsaufwand mit Aufschlag, falls der Boost aktiv ist und die Bezahlware betroffen ist. */
export function applyResearchBoostCost(
  effort: number,
  commodityId: number | null | undefined,
  boost: ProductionBoostState | null,
): number {
  if (!boost?.active || commodityId == null) return effort;
  if (!PRODUCTION_BOOST_RESEARCH_COMMODITY_IDS.has(commodityId)) return effort;
  return effort * PRODUCTION_BOOST_RESEARCH_MULTIPLIER;
}
