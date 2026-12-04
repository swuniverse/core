/**
 * Asteroiden-Feldtypen des Karteneditors (`duennes_asteroidenfeld_701` usw.).
 * Das Suffix ist die Asteroiden-classId. Solche Felder muessen immer ein
 * kolonisierbares Asteroiden-Objekt tragen; Planeten und Monde teilen sich
 * kein Feld mit einem Asteroiden.
 */
const ASTEROID_FIELD_TYPE_PATTERN = /^(?:duennes|mittleres|dichtes)_asteroidenfeld_(701|702|703)$/;

export function asteroidClassIdForFieldTypeKey(key: string | null | undefined): number | null {
  const match = key ? ASTEROID_FIELD_TYPE_PATTERN.exec(key) : null;
  return match ? Number(match[1]) : null;
}
