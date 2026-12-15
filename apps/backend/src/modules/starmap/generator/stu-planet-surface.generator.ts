import { SurfaceCatalog } from '../../game-data/surface-catalog';
import { SeededRNG } from './seeded-rng';
import {
  type StuSurfaceClassConfig,
  type StuSurfacePhaseConfig,
} from './stu-surface-class-configs';

export enum StuPlanetSurfaceLayer {
  ORBIT = 'ORBIT',
  SURFACE = 'SURFACE',
  UNDERGROUND = 'UNDERGROUND',
}

export interface StuPlanetSurfaceFieldData {
  layer: StuPlanetSurfaceLayer;
  fieldIndex: number;
  px: number;
  py: number;
  fieldType: number;
  terrainTileId: number;
}

export interface StuPlanetSurfaceConfig {
  classId: number;
  name: string;
  width: number;
  surfaceHeight: number;
  hasOrbit: boolean;
  hasUnderground: boolean;
  fields: StuPlanetSurfaceFieldData[];
}

interface WeightedField {
  x: number;
  y: number;
  baseWeight: number;
  weight: number;
}

export function getStuSurfaceClassConfig(classId: number, catalog: SurfaceCatalog): StuSurfaceClassConfig | null {
  return catalog.profiles.get(classId) ?? null;
}
export function getSupportedStuSurfaceClassIds(catalog: SurfaceCatalog): number[] {
  return [...catalog.profiles.keys()];
}
export function supportsStuSurface(classId: number | null | undefined, catalog: SurfaceCatalog): boolean {
  return typeof classId === 'number' && catalog.profiles.has(classId);
}
export function normalizeStuTerrainType(terrainTileId: number, catalog: SurfaceCatalog): number {
  return catalog.normalize(terrainTileId);
}

export class StuPlanetSurfaceGenerator {
  constructor(private readonly catalog: SurfaceCatalog) {}
  generate(
    classId: number,
    seed: string,
    bonusFieldAmount = 2,
  ): StuPlanetSurfaceConfig {
    const config =
      this.catalog.profiles.get(classId) ??
      this.catalog.profiles.get(this.catalog.document.settings.defaultClassId)!;
    const rng = new SeededRNG(`${seed}:${classId}`);
    const bonusPhases = this.createBonusPhases(config, rng, bonusFieldAmount);
    const surface = this.doPhases(
      config.width,
      config.surfaceHeight,
      config.surfaceBaseField,
      [...config.surfacePhases, ...bonusPhases],
      rng,
    );
    const orbit = config.hasOrbit
      ? this.doPhases(
          config.width,
          2,
          config.orbitBaseField,
          config.orbitPhases,
          rng,
        )
      : [];
    const underground = config.hasUnderground
      ? this.doPhases(
          config.width,
          2,
          config.undergroundBaseField,
          config.undergroundPhases,
          rng,
        )
      : [];

    let fieldIndex = 0;
    const fields: StuPlanetSurfaceFieldData[] = [];
    this.appendFields(
      fields,
      orbit,
      StuPlanetSurfaceLayer.ORBIT,
      config.width,
      fieldIndex,
    );
    fieldIndex += orbit.length;
    this.appendFields(
      fields,
      surface,
      StuPlanetSurfaceLayer.SURFACE,
      config.width,
      fieldIndex,
    );
    fieldIndex += surface.length;
    this.appendFields(
      fields,
      underground,
      StuPlanetSurfaceLayer.UNDERGROUND,
      config.width,
      fieldIndex,
    );

    return {
      classId: config.classId,
      name: config.name,
      width: config.width,
      surfaceHeight: config.surfaceHeight,
      hasOrbit: config.hasOrbit,
      hasUnderground: config.hasUnderground,
      fields,
    };
  }

  private appendFields(
    target: StuPlanetSurfaceFieldData[],
    fieldTypes: number[],
    layer: StuPlanetSurfaceLayer,
    width: number,
    startIndex: number,
  ): void {
    fieldTypes.forEach((terrainTileId, offset) => {
      target.push({
        layer,
        fieldIndex: startIndex + offset,
        px: (offset % width) + 1,
        py: Math.floor(offset / width) + 1,
        fieldType: this.catalog.normalize(terrainTileId),
        terrainTileId,
      });
    });
  }

  private doPhases(
    width: number,
    height: number,
    baseFieldType: number,
    phases: StuSurfacePhaseConfig[],
    rng: SeededRNG,
  ): number[] {
    const fieldArray = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => baseFieldType),
    );

    for (const phase of phases) {
      for (let i = 0; i < phase.num; i++) {
        const weighting = this.getWeightingList(fieldArray, phase);
        if (weighting.length === 0) break;
        const field = this.weightedDraw(weighting, phase.fragmentation, rng);
        const current = fieldArray[field.y][field.x];
        const possibleTargets = phase.from.flatMap((fromType, index) =>
          current === fromType ? [phase.to[index]] : [],
        );
        if (possibleTargets.length > 0) {
          fieldArray[field.y][field.x] = rng.choice(possibleTargets);
        }
      }
    }

    return fieldArray.flat();
  }

  private weightedDraw(
    fields: WeightedField[],
    fragmentation: number,
    rng: SeededRNG,
  ): WeightedField {
    return fields
      .map((field) => ({
        ...field,
        weight: rng.nextInt(1, Math.ceil(field.baseWeight + fragmentation)),
      }))
      .sort((a, b) => b.weight - a.weight || rng.nextInt(-1, 1))[0];
  }

  private getWeightingList(
    fieldArray: number[][],
    phase: StuSurfacePhaseConfig,
  ): WeightedField[] {
    const height = fieldArray.length;
    const width = fieldArray[0]?.length ?? 0;
    const result: WeightedField[] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!phase.from.includes(fieldArray[y][x])) continue;

        let baseWeight = 1;
        if (
          (phase.mode === 'polar' || phase.mode === 'strict polar') &&
          (y === 0 || y === height - 1)
        ) {
          baseWeight += 1;
        }
        if (phase.mode === 'top left' && y === 0 && x === 0) baseWeight += 2;
        if (phase.mode === 'polar seeding north' && y === 0) baseWeight += 2;
        if (phase.mode === 'polar seeding south' && y === height - 1) {
          baseWeight += 2;
        }
        if (
          phase.mode === 'equatorial' &&
          ((y === 2 && height === 5) || ((y === 2 || y === 3) && height === 6))
        ) {
          baseWeight += 1;
        }

        if (
          ![
            'nocluster',
            'forced adjacency',
            'forced rim',
            'polar seeding north',
            'polar seeding south',
          ].includes(phase.mode)
        ) {
          baseWeight += this.countAdjacentWeight(fieldArray, x, y, phase.to);
        }

        if (phase.mode === 'polar seeding north' && y === 0) {
          baseWeight += this.countHorizontalWeight(
            fieldArray,
            x,
            y,
            phase.to,
            2,
          );
        }
        if (phase.mode === 'polar seeding south' && y === height - 1) {
          baseWeight += this.countHorizontalWeight(
            fieldArray,
            x,
            y,
            phase.to,
            2,
          );
        }

        if (phase.adjacent.length > 0) {
          baseWeight += this.countAdjacentWeight(
            fieldArray,
            x,
            y,
            phase.adjacent,
          );
        }

        if (phase.noadjacent.length > 0) {
          for (const terrain of phase.noadjacent) {
            if (
              this.countAdjacentWeight(fieldArray, x, y, [terrain]) >
              phase.noadjacentlimit
            ) {
              baseWeight = 0;
            }
          }
        }

        if (phase.mode === 'forced adjacency' && baseWeight < 2) baseWeight = 0;
        if (phase.mode === 'forced rim' && baseWeight < 1.5) baseWeight = 0;
        if (phase.mode === 'polar' && y > 1 && y < height - 2) baseWeight = 0;
        if (phase.mode === 'strict polar' && y > 0 && y < height - 1) {
          baseWeight = 0;
        }
        if (phase.mode === 'polar seeding north' && y > 1) baseWeight = 0;
        if (phase.mode === 'polar seeding south' && y < height - 2)
          baseWeight = 0;
        if (phase.mode === 'equatorial' && height === 6 && (y < 2 || y > 3)) {
          baseWeight = 0;
        }
        if (phase.mode === 'equatorial' && height === 5 && (y < 2 || y > 3)) {
          baseWeight = 0;
        }
        if (phase.mode === 'lower orbit' && y !== 1) baseWeight = 0;
        if (phase.mode === 'upper orbit' && y !== 0) baseWeight = 0;
        if (phase.mode === 'tidal seeding' && x !== 0) baseWeight = 0;
        if (phase.mode === 'top left' && (y !== 0 || x !== 0)) baseWeight = 0;
        if (
          phase.mode === 'right' &&
          (phase.adjacent.length === 0 ||
            this.isFieldUnequal(fieldArray, x - 1, y, phase.adjacent[0]))
        ) {
          baseWeight = 0;
        }
        if (
          phase.mode === 'below' &&
          (phase.adjacent.length === 0 ||
            this.isFieldUnequal(fieldArray, x, y - 1, phase.adjacent[0]))
        ) {
          baseWeight = 0;
        }
        if (
          phase.mode === 'crater seeding' &&
          (x === width - 1 || y === height - 1)
        ) {
          baseWeight = 0;
        }

        if (baseWeight > 0) result.push({ x, y, baseWeight, weight: 0 });
      }
    }

    return result;
  }

  private countAdjacentWeight(
    fieldArray: number[][],
    x: number,
    y: number,
    terrainTypes: number[],
  ): number {
    let weight = 0;
    for (const terrain of terrainTypes) {
      if (this.isFieldEqual(fieldArray, x - 1, y, terrain)) weight += 1;
      if (this.isFieldEqual(fieldArray, x + 1, y, terrain)) weight += 1;
      if (this.isFieldEqual(fieldArray, x, y - 1, terrain)) weight += 1;
      if (this.isFieldEqual(fieldArray, x, y + 1, terrain)) weight += 1;
      if (this.isFieldEqual(fieldArray, x - 1, y - 1, terrain)) weight += 0.5;
      if (this.isFieldEqual(fieldArray, x + 1, y + 1, terrain)) weight += 0.5;
      if (this.isFieldEqual(fieldArray, x + 1, y - 1, terrain)) weight += 0.5;
      if (this.isFieldEqual(fieldArray, x - 1, y + 1, terrain)) weight += 0.5;
    }
    return weight;
  }

  private countHorizontalWeight(
    fieldArray: number[][],
    x: number,
    y: number,
    terrainTypes: number[],
    multiplier: number,
  ): number {
    let weight = 0;
    for (const terrain of terrainTypes) {
      if (this.isFieldEqual(fieldArray, x - 1, y, terrain))
        weight += multiplier;
      if (this.isFieldEqual(fieldArray, x + 1, y, terrain))
        weight += multiplier;
    }
    return weight;
  }

  private isFieldEqual(
    fieldArray: number[][],
    x: number,
    y: number,
    terrain: number,
  ): boolean {
    return (
      y >= 0 &&
      y < fieldArray.length &&
      x >= 0 &&
      x < fieldArray[y].length &&
      fieldArray[y][x] === terrain
    );
  }

  private isFieldUnequal(
    fieldArray: number[][],
    x: number,
    y: number,
    terrain: number,
  ): boolean {
    return !this.isFieldEqual(fieldArray, x, y, terrain);
  }

  private createBonusPhases(
    config: StuSurfaceClassConfig,
    rng: SeededRNG,
    bonusFieldAmount: number,
  ): StuSurfacePhaseConfig[] {
    let remaining =
      config.width !== 10 ? bonusFieldAmount - 1 : bonusFieldAmount;
    if (remaining <= 0) return [];

    const bonusTypes = config.bonusTypes.length > 0
      ? config.bonusTypes
      : this.catalog.document.settings.fallbackBonusTypes;

    const phases: StuSurfacePhaseConfig[] = [];
    for (const bonusType of rng.shuffle([...bonusTypes])) {
      if (remaining <= 0) break;
      const phase = this.maybeBonusPhase(rng, () =>
        this.bonusPhaseForType(bonusType),
      );
      if (phase) {
        phases.push(phase);
        remaining -= 1;
      }
    }
    return phases;
  }

  private bonusPhaseForType(
    type: string,
  ): StuSurfacePhaseConfig | null {
    return this.catalog.bonuses.get(type) ?? null;
  }

  private maybeBonusPhase(
    rng: SeededRNG,
    build: () => StuSurfacePhaseConfig | null,
  ): StuSurfacePhaseConfig | null {
    if (rng.nextInt(1, 100) > 75) return null;
    return build();
  }
}
