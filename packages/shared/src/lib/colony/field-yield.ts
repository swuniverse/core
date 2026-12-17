/** Anteil eines Ertrags: Katalogwert plus Zuschlag durch einen Bonus-Marker. */
export interface ColonyYieldPartDto {
  base: number;
  marker: number;
}

/**
 * Ertrag eines Gebäudes auf einem Feld, vom Backend aus der Koloniebilanz gerechnet.
 * Energie `base` enthält den Solarertrag der Kolonie. Summe einer Zeile = base + marker + boost + bugHunter.
 */
export interface ColonyFieldYieldDto {
  energy: ColonyYieldPartDto;
  housing: ColonyYieldPartDto;
  production: Array<
    ColonyYieldPartDto & {
      commodityId: number;
      /** Start-Produktionsboost. */
      boost: number;
      /** Kammerjäger, ohne Zufall abgerundet. */
      bugHunter: number;
    }
  >;
}
