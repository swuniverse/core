import type { SurfaceCatalog } from '../../game-data/surface-catalog';
/**
 * STU-classId <-> SWU-Archetyp - Zuordnung fuer den Admin-Schalter
 * "SET EMPTY TO SWU" / "SET EMPTY TO STU" (siehe starmap-admin.service.ts).
 * Nur unbewohnte Planeten/Monde werden umgestellt - Felder existieren fuer
 * unkolonisierte Objekte noch nicht (die entstehen erst bei der eigentlichen
 * Kolonisierung), es muss also nur die classId (und zum Zurueckstellen die
 * gesicherte originalClassId) angefasst werden. Rotation/Body-Feature (nur
 * fuer die Klassen relevant, die NICHT rotating+base sind - S/T/J) werden als
 * kleiner technischer Suffix im Namen kodiert (siehe inferSwuInstanceFromName
 * in swu-planet-archetypes.generator.ts - das ist bereits die einzige Quelle
 * dafuer, solange CelestialObject keine eigenen Spalten dafuer hat).
 *
 * Aus der Balancing-Konversation (stu-colony-classes.yaml, Klassen-Buchstabe
 * -> Archetyp):
 *   M -> Erdaehnlich, L -> Waldplanet, O -> Ozeanwelt, K -> Marsartig,
 *   H -> Wueste, P/P-T -> Arktisch, X -> Lavaplanet, G -> Tundraartig,
 *   Q -> Gasplanet Variante A, D -> Mondartig, N -> Giftwelt,
 *   I-1/2/3 -> Gasplanet Variante B/C/D, J-1/2/3 -> Gasplanet Variante B/C/D
 *   MIT RING, S -> Ozeanwelt gebunden (Tagseite Meer/Nachtseite Eis, mild),
 *   T -> Erdaehnlich gebunden (Tagseite "richtig heiss", Eyeball-Planet).
 * "-R"-Varianten (Ring) teilen sich denselben Buchstaben/dieselbe Zuordnung
 * wie ihre Basis-Klasse. S/T/N/I-x/J-x hatten VORHER keine baseProduction in
 * stu-colony-classes.yaml eingetragen (dort als "Platzhalter" behandelt) -
 * sind aber laut Auftraggeber echte, bespielbare Klassen.
 */

import { buildSwuTestClassId } from './swu-system-generator';
import { findArchetypeBySwuClassId } from './swu-archetype-registry';
import type {
  SwuBodyFeature,
  SwuRotationType,
} from './swu-planet-archetypes.generator';
import {
  SWU_ROTATION_CODE,
  SWU_BODY_FEATURE_CODE,
} from './swu-planet-archetypes.generator';

interface SwuArchetypeRef {
  typeId: number;
  variant: string | null;
  /** Default 'rotating' - nur bei S/T (gebunden) abweichend. */
  rotation?: SwuRotationType;
  /** Default 'base' - nur bei J-1/2/3 (Ring) abweichend. */
  bodyFeature?: SwuBodyFeature;
}

/** SWU-Archetyp-Referenz (typeId+variant+rotation/bodyFeature) fuer eine STU-classId, null wenn unbekannt. */
export function getSwuArchetypeForStuClassId(classId: number, catalog: SurfaceCatalog): SwuArchetypeRef | null {
  return (catalog.document.archetypeMappings.find(row => row.classId === classId) as SwuArchetypeRef | undefined) ?? null;
}

/** Synthetische SWU-classId fuer eine STU-classId, null wenn keine Zuordnung existiert. */
export function getSwuClassIdForStuClassId(classId: number, catalog: SurfaceCatalog): number | null {
  const archetype = getSwuArchetypeForStuClassId(classId, catalog);
  if (!archetype) return null;
  return buildSwuTestClassId(archetype.typeId, archetype.variant);
}

/** Alle STU-classIds, fuer die eine SWU-Zuordnung existiert (Grundlage fuer die "SET EMPTY TO SWU"-Abfrage). */
export function getMappedStuClassIds(catalog: SurfaceCatalog): number[] {
  return catalog.document.archetypeMappings.map(row => row.classId);
}

const SWU_NAME_SUFFIX_PATTERN = / \[P\d+[GR][RMB]\]$/;

/**
 * Technischer Namens-Suffix (z.B. " [P1GB]"), NUR wenn Rotation/Body-Feature
 * vom Default (rotating+base) abweichen - sonst null (kein Suffix noetig,
 * inferSwuInstanceFromName faellt dann ohnehin auf rotating+base zurueck).
 * Wird an den bestehenden (echten) Objektnamen angehaengt, nicht anstelle -
 * "Coruscant" -> "Coruscant [P1GB]", der Name bleibt lesbar.
 */
export function getSwuNameSuffixForStuClassId(classId: number, catalog: SurfaceCatalog): string | null {
  const archetype = getSwuArchetypeForStuClassId(classId, catalog);
  if (!archetype) return null;
  const rotation = archetype.rotation ?? 'rotating';
  const bodyFeature = archetype.bodyFeature ?? 'base';
  if (rotation === 'rotating' && bodyFeature === 'base') return null;
  return ` [P${archetype.typeId}${SWU_ROTATION_CODE[rotation]}${SWU_BODY_FEATURE_CODE[bodyFeature]}]`;
}

/** Entfernt einen zuvor per getSwuNameSuffixForStuClassId angehaengten Suffix wieder (Umkehrung beim Zurueckstellen auf STU). */
export function stripSwuNameSuffix(name: string | null): string | null {
  if (!name) return name;
  return name.replace(SWU_NAME_SUFFIX_PATTERN, '');
}

/**
 * Stellt ein Objekt mit bekannter STU-classId auf seinen SWU-Archetyp um
 * (classId tauschen, urspruengliche in originalClassId sichern, Namens-Suffix
 * anhaengen). Gibt false zurueck, wenn keine Zuordnung existiert - das Objekt
 * bleibt dann unveraendert. Gemeinsame Logik fuer die Admin-Umstellung und das
 * automatische Umstellen beim Aufgeben einer Kolonie.
 */
export function convertObjectToSwu(object: {
  classId: number | null;
  originalClassId: number | null;
  name: string | null;
  swuRotation?: SwuRotationType | null;
  swuRing?: boolean;
  isColonizable?: boolean;
}, catalog: SurfaceCatalog): boolean {
  if (object.classId == null) return false;
  const swuClassId = getSwuClassIdForStuClassId(object.classId, catalog);
  if (swuClassId == null) return false;
  const archetype = getSwuArchetypeForStuClassId(object.classId, catalog);
  object.originalClassId = object.classId;
  object.classId = swuClassId;
  object.swuRotation = archetype?.rotation ?? 'rotating';
  object.swuRing = archetype?.bodyFeature === 'ring';
  // Kolonisierbarkeit folgt dem SWU-Archetyp, nicht der alten STU-Klasse
  // (z.B. STU "S" ist unbewohnbar, SWU "Ozeanwelt gebunden" aber landable).
  object.isColonizable = findArchetypeBySwuClassId(swuClassId)?.landable ?? false;
  const suffix = getSwuNameSuffixForStuClassId(object.originalClassId, catalog);
  if (suffix) {
    object.name = `${stripSwuNameSuffix(object.name) ?? ''}${suffix}`;
  }
  return true;
}
