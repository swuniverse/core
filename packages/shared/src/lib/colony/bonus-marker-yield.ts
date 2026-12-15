/**
 * Planetare Bonus-Marker: ein Gebaeude auf einem Marker-Feld liefert den
 * doppelten Ertrag ("zaehlt wie zwei Felder"). Verbrauch/Kosten bleiben.
 *   PHRIK            -> positive Produktion (Bergbau)
 *   FERTILE(_WATER)  -> positive Nahrungsproduktion
 *   ENERGY           -> positive Energieproduktion
 *   ATTRACTIVE       -> Wohnraum (bevPro)
 * KYBER wirkt nicht pro Gebaeude (eine zusaetzliche Kyber-Quelle: +1 Kyber-Vorkommen pro Tick).
 * Gemeinsame Quelle fuer Backend-Rechnung und Frontend-Anzeige.
 */
export const BONUS_MARKER_YIELD_FACTOR = 2;

/** Nahrung (Commodity-ID 1) - Ziel des Fruchtbar-Markers. */
const FOOD_COMMODITY_ID = 800000001;

export function bonusMarkerEnergyFactor(marker: string | null | undefined): number {
  return marker === 'ENERGY' ? BONUS_MARKER_YIELD_FACTOR : 1;
}

export function bonusMarkerHousingFactor(marker: string | null | undefined): number {
  return marker === 'ATTRACTIVE' ? BONUS_MARKER_YIELD_FACTOR : 1;
}

export function bonusMarkerProductionFactor(
  marker: string | null | undefined,
  commodityId: number,
): number {
  switch (marker) {
    case 'PHRIK':
      return BONUS_MARKER_YIELD_FACTOR;
    case 'FERTILE':
    case 'FERTILE_WATER':
      return commodityId === FOOD_COMMODITY_ID ? BONUS_MARKER_YIELD_FACTOR : 1;
    default:
      return 1;
  }
}

/**
 * Ertrag eines Gebaeudes auf einem Feld mit (aktivem) Marker: Energie,
 * Wohnraum und Produktion, nur positive Werte verdoppelt.
 */
export function applyBonusMarkerYield<
  T extends {
    epsProc?: number | null;
    bevPro?: number | null;
    production: Array<{ commodityId: number; amount: number }>;
  },
>(building: T, marker: string | null | undefined): T {
  if (!marker) return building;
  const epsProc = building.epsProc ?? 0;
  return {
    ...building,
    epsProc: epsProc > 0 ? epsProc * bonusMarkerEnergyFactor(marker) : epsProc,
    bevPro: (building.bevPro ?? 0) * bonusMarkerHousingFactor(marker),
    production: building.production.map((output) =>
      output.amount > 0
        ? {
            ...output,
            amount:
              output.amount * bonusMarkerProductionFactor(marker, output.commodityId),
          }
        : output,
    ),
  };
}
