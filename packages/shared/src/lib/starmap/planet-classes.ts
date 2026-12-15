export type StuCelestialObjectKind =
  | 'PLANET'
  | 'RING_PLANET'
  | 'MOON'
  | 'ASTEROID';

export type StuColonizationCategory =
  | 'STARTER'
  | 'TECH'
  | 'ASTEROID_TECH'
  | 'UNINHABITABLE'
  | 'UNUSED';

export interface StuCelestialClassDefinition {
  id: number;
  code: string;
  name: string;
  description: string;
  objectKind: StuCelestialObjectKind;
  /** Matches backend CelestialObjectType: PLANET=1, MOON=2, ASTEROID=3. */
  celestialObjectType: 1 | 2 | 3;
  colonization: StuColonizationCategory;
  allowStart: boolean;
  assetId?: number;
  variant?: 'NORMAL' | 'RING' | 'THIN' | 'MEDIUM' | 'DENSE' | 'UNUSED';
  group?:
    | 'M_CLASS'
    | 'L_CLASS'
    | 'O_CLASS'
    | 'HOSTILE'
    | 'EXTREME'
    | 'UNINHABITABLE'
    | 'ASTEROID';
}

const PLANET_DESCRIPTIONS: Record<string, string> = {
  M: 'Erdähnlich — ausgewogene Mischung aus Ozeanen, Landmassen und Polkappen',
  L: 'Bewaldet — dichte Vegetation, Wälder und fruchtbare Landflächen',
  O: 'Ozeanisch — wasserreich mit wenigen Landmassen',
  S: 'Unbewohnbar — gebundene Rotation mit extremer Tag-/Nachtseite',
  T: 'Unbewohnbar — gebundene Rotation mit extremen Temperaturzonen',
  K: 'Marsähnlich/Ödland — karg und trocken, technologieabhängig kolonisierbar',
  H: 'Wüstenbedeckt — lebensfeindlich, technologieabhängig kolonisierbar',
  P: 'Eisbedeckt — lebensfeindlich, technologieabhängig kolonisierbar',
  'P-T': 'Eis-Wasser-Mix — P-Unterklasse mit geringen Wasserfeldern',
  X: 'Vulkanisch — extreme Klasse, technologieabhängig kolonisierbar',
  G: 'Tundrabedeckt — lebensfeindlich, technologieabhängig kolonisierbar',
  Q: 'Dichte Atmosphäre — extreme Klasse, technologieabhängig kolonisierbar',
  N: 'Unbewohnbar — reduktive Atmosphäre',
  D: 'Mondähnlich/Fels — lebensfeindlich, technologieabhängig kolonisierbar',
  'I-1': 'Gasriese — unbewohnbar',
  'I-2': 'Gasriese — unbewohnbar',
  'I-3': 'Gasriese — unbewohnbar',
  'J-1': 'Gasriese mit Ring — unbewohnbar',
  'J-2': 'Gasriese mit Ring — unbewohnbar',
  'J-3': 'Gasriese mit Ring — unbewohnbar',
};

function planet(
  id: number,
  code: string,
  colonization: StuColonizationCategory,
  allowStart = false,
): StuCelestialClassDefinition {
  return {
    id,
    code,
    name: `Klasse ${code}`,
    description: PLANET_DESCRIPTIONS[code] ?? `Klasse ${code}`,
    objectKind: 'PLANET',
    celestialObjectType: 1,
    colonization,
    allowStart,
    group:
      colonization === 'STARTER'
        ? code === 'M'
          ? 'M_CLASS'
          : code === 'L'
            ? 'L_CLASS'
            : 'O_CLASS'
        : colonization === 'UNINHABITABLE'
          ? 'UNINHABITABLE'
          : code === 'Q' || code === 'X'
            ? 'EXTREME'
            : 'HOSTILE',
  };
}

function ringPlanet(
  id: number,
  code: string,
  colonization: StuColonizationCategory,
): StuCelestialClassDefinition {
  const baseCode = code.replace('-R', '');
  return {
    id,
    code,
    name: `Klasse ${code}`,
    description: `${PLANET_DESCRIPTIONS[baseCode] ?? `Klasse ${baseCode}`} — Ringplanet`,
    objectKind: 'RING_PLANET',
    celestialObjectType: 1,
    colonization,
    allowStart: false,
    variant: 'RING',
    group:
      colonization === 'UNINHABITABLE'
        ? 'UNINHABITABLE'
        : baseCode === 'Q' || baseCode === 'X'
          ? 'EXTREME'
          : 'HOSTILE',
  };
}

function moon(
  id: number,
  code: string,
  colonization: StuColonizationCategory,
  variant?: 'UNUSED',
): StuCelestialClassDefinition {
  return {
    id,
    code,
    name: variant === 'UNUSED' ? 'unused' : `Klasse ${code}`,
    description:
      variant === 'UNUSED'
        ? 'Nicht verwendeter STU-Mondtyp; darf nicht generiert werden'
        : `${PLANET_DESCRIPTIONS[code] ?? `Klasse ${code}`} — Mond`,
    objectKind: 'MOON',
    celestialObjectType: 2,
    colonization,
    allowStart: false,
    variant,
    group:
      colonization === 'UNUSED' || colonization === 'UNINHABITABLE'
        ? 'UNINHABITABLE'
        : code === 'Q' || code === 'X'
          ? 'EXTREME'
          : colonization === 'STARTER'
            ? code === 'M'
              ? 'M_CLASS'
              : code === 'L'
                ? 'L_CLASS'
                : 'O_CLASS'
            : 'HOSTILE',
  };
}

function asteroid(
  id: number,
  family: 'Normal' | 'Gelb' | 'Braun' | 'Eis',
  density: 'Dünnes' | 'Mittleres' | 'Dichtes',
  variant: 'THIN' | 'MEDIUM' | 'DENSE',
): StuCelestialClassDefinition {
  const ice = family === 'Eis';
  const name = `${density} ${ice ? 'Eisasteroidenfeld' : 'Asteroidenfeld'}`;
  return {
    id,
    code: `${family}-${variant}`,
    name,
    description: `${name} — technologieabhängig kolonisierbares Asteroidenfeld`,
    objectKind: 'ASTEROID',
    celestialObjectType: 3,
    colonization: 'ASTEROID_TECH',
    allowStart: false,
    variant,
    group: 'ASTEROID',
  };
}

export const STU_CELESTIAL_CLASSES = [
  planet(800800001, 'M', 'STARTER', true),
  planet(800800002, 'L', 'STARTER', true),
  planet(800800003, 'O', 'STARTER', true),
  planet(800800004, 'S', 'UNINHABITABLE'),
  planet(800800005, 'T', 'UNINHABITABLE'),
  planet(800800006, 'K', 'TECH'),
  planet(800800007, 'H', 'TECH'),
  planet(800800008, 'P', 'TECH'),
  planet(800800009, 'P-T', 'TECH'),
  planet(800800010, 'X', 'TECH'),
  planet(800800011, 'G', 'TECH'),
  planet(800800012, 'Q', 'TECH'),
  planet(800800013, 'N', 'UNINHABITABLE'),
  planet(800800014, 'D', 'TECH'),
  planet(800800015, 'I-1', 'UNINHABITABLE'),
  planet(800800016, 'I-2', 'UNINHABITABLE'),
  planet(800800017, 'I-3', 'UNINHABITABLE'),
  ringPlanet(800800018, 'M-R', 'TECH'),
  ringPlanet(800800019, 'L-R', 'TECH'),
  ringPlanet(800800020, 'O-R', 'TECH'),
  ringPlanet(800800021, 'K-R', 'TECH'),
  ringPlanet(800800022, 'H-R', 'TECH'),
  ringPlanet(800800023, 'P-R', 'TECH'),
  ringPlanet(800800024, 'X-R', 'TECH'),
  ringPlanet(800800025, 'D-R', 'TECH'),
  ringPlanet(800800026, 'J-1', 'UNINHABITABLE'),
  ringPlanet(800800027, 'J-2', 'UNINHABITABLE'),
  ringPlanet(800800028, 'J-3', 'UNINHABITABLE'),
  moon(800800029, 'M', 'TECH'),
  moon(800800030, 'L', 'TECH'),
  moon(800800031, 'O', 'TECH'),
  moon(800800032, 'S', 'UNINHABITABLE'),
  moon(800800033, 'T', 'UNINHABITABLE'),
  moon(800800034, 'K', 'TECH'),
  moon(800800035, 'H', 'TECH'),
  moon(800800036, 'P', 'TECH'),
  moon(800800037, 'P-T', 'TECH'),
  moon(800800038, 'X', 'TECH'),
  moon(800800039, 'G', 'TECH'),
  moon(800800040, 'Q', 'TECH'),
  moon(800800041, 'N', 'UNINHABITABLE'),
  moon(800800042, 'D', 'TECH'),
  moon(800800043, 'unused', 'UNUSED', 'UNUSED'),
  asteroid(800800044, 'Normal', 'Dünnes', 'THIN'),
  asteroid(800800045, 'Normal', 'Mittleres', 'MEDIUM'),
  asteroid(800800046, 'Normal', 'Dichtes', 'DENSE'),
  asteroid(800800047, 'Gelb', 'Dünnes', 'THIN'),
  asteroid(800800048, 'Gelb', 'Mittleres', 'MEDIUM'),
  asteroid(800800049, 'Gelb', 'Dichtes', 'DENSE'),
  asteroid(800800050, 'Braun', 'Dünnes', 'THIN'),
  asteroid(800800051, 'Braun', 'Mittleres', 'MEDIUM'),
  asteroid(800800052, 'Braun', 'Dichtes', 'DENSE'),
  asteroid(800800053, 'Eis', 'Dünnes', 'THIN'),
  asteroid(800800054, 'Eis', 'Mittleres', 'MEDIUM'),
  asteroid(800800055, 'Eis', 'Dichtes', 'DENSE'),
] as const satisfies readonly StuCelestialClassDefinition[];

export const STU_CELESTIAL_CLASS_BY_ID = new Map<
  number,
  StuCelestialClassDefinition
>(STU_CELESTIAL_CLASSES.map((definition) => [definition.id, definition]));

export const STU_STARTER_PLANET_CLASS_IDS = STU_CELESTIAL_CLASSES.filter(
  (definition) => definition.allowStart && definition.objectKind === 'PLANET',
).map((definition) => definition.id);

export function getStuCelestialClass(
  classId: number | null | undefined,
): StuCelestialClassDefinition | undefined {
  return classId == null ? undefined : STU_CELESTIAL_CLASS_BY_ID.get(classId);
}

export function getStuClassLabel(classId: number | null | undefined): string {
  return (
    getStuCelestialClass(classId)?.code ??
    (classId == null ? 'Unbekannt' : String(classId))
  );
}

export function getStuClassName(classId: number | null | undefined): string {
  return (
    getStuCelestialClass(classId)?.name ??
    (classId == null ? 'Unbekannt' : String(classId))
  );
}

export function getStuClassDescription(
  classId: number | null | undefined,
): string {
  return getStuCelestialClass(classId)?.description ?? 'Unbekannte Klasse';
}

export function isStarterPlanetClass(
  classId: number | null | undefined,
): boolean {
  return getStuCelestialClass(classId)?.allowStart === true;
}

export function isHabitableByClass(
  classId: number | null | undefined,
): boolean {
  const definition = getStuCelestialClass(classId);
  return (
    !!definition &&
    definition.colonization !== 'UNINHABITABLE' &&
    definition.colonization !== 'UNUSED'
  );
}

export function requiresColonizationTech(
  classId: number | null | undefined,
): boolean {
  const colonization = getStuCelestialClass(classId)?.colonization;
  return colonization === 'TECH' || colonization === 'ASTEROID_TECH';
}

export function getClassIdsByObjectType(
  celestialObjectType: 1 | 2 | 3,
  options: { includeUnused?: boolean } = {},
): number[] {
  return STU_CELESTIAL_CLASSES.filter(
    (definition) => definition.celestialObjectType === celestialObjectType,
  )
    .filter(
      (definition) =>
        options.includeUnused || definition.colonization !== 'UNUSED',
    )
    .map((definition) => definition.id);
}

export function getClassIdsByKind(
  objectKind: StuCelestialObjectKind,
  options: { includeUnused?: boolean } = {},
): number[] {
  return STU_CELESTIAL_CLASSES.filter(
    (definition) => definition.objectKind === objectKind,
  )
    .filter(
      (definition) =>
        options.includeUnused || definition.colonization !== 'UNUSED',
    )
    .map((definition) => definition.id);
}
