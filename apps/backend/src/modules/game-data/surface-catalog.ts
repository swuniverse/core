import type { StuSurfaceClassConfig, StuSurfacePhaseConfig } from '../starmap/generator/stu-surface-class-configs';

export interface TerrainTileDef {
  key: string;
  layer: 'ORBIT' | 'SURFACE' | 'UNDERGROUND';
  numericId: number | null;
  surfaceTypeId: number | null;
  dayAsset: string;
  nightAsset: string;
  resourceModifier: number;
}
export interface SurfaceCatalogDocument {
  profiles: StuSurfaceClassConfig[];
  tiles: TerrainTileDef[];
  bonuses: {type: string; phase: StuSurfacePhaseConfig}[];
  settings: {defaultClassId: number; fallbackBonusTypes: string[]};
  archetypeMappings: {classId: number; typeId: number; variant: string | null; rotation?: string; bodyFeature?: string}[];
}

/** One cache value is replaced atomically with its DB domain. */
export class SurfaceCatalog {
  readonly profiles: Map<number, StuSurfaceClassConfig>;
  readonly tiles: Map<string, TerrainTileDef>;
  readonly bonuses: Map<string, StuSurfacePhaseConfig>;
  constructor(readonly document: SurfaceCatalogDocument) {
    this.profiles = new Map(document.profiles.map(row => [row.classId, row]));
    this.tiles = new Map(document.tiles.map(row => [row.key, row]));
    this.bonuses = new Map(document.bonuses.map(row => [row.type, row.phase]));
    if (!this.profiles.has(document.settings.defaultClassId)) throw new Error('Standard-Oberflächenprofil fehlt');
    if (this.profiles.size !== document.profiles.length || this.tiles.size !== document.tiles.length || this.bonuses.size !== document.bonuses.length)
      throw new Error('Doppelte Oberflächenschlüssel');
    const numeric = new Set(document.tiles.flatMap(row => row.numericId === null ? [] : [row.numericId]));
    for (const tile of document.tiles) {
      if (!['ORBIT','SURFACE','UNDERGROUND'].includes(tile.layer)) throw new Error('Ungültige Kachelebene');
      if (tile.numericId !== null && (String(tile.numericId) !== tile.key || tile.numericId <= 0)) throw new Error('Kachelschlüssel und numerische Identität widersprechen sich');
      if (tile.resourceModifier < 0) throw new Error('Negativer Ressourcenmodifikator');
    }
    const checkPhase = (phase: StuSurfacePhaseConfig) => {
      if (phase.from.length !== phase.to.length || phase.num < 0 || phase.fragmentation < 0 || phase.noadjacentlimit < 0)
        throw new Error('Ungültige Oberflächenphase');
      for (const id of [...phase.from, ...phase.to, ...phase.adjacent, ...phase.noadjacent])
        if (id !== 0 && !numeric.has(id)) throw new Error(`Phasenkachel fehlt: ${id}`);
    };
    for (const profile of document.profiles) {
      if (profile.width <= 0 || profile.surfaceHeight <= 0) throw new Error('Oberflächengröße muss positiv sein');
      for (const id of [profile.surfaceBaseField, ...(profile.hasOrbit ? [profile.orbitBaseField] : []), ...(profile.hasUnderground ? [profile.undergroundBaseField] : [])])
        if (!numeric.has(id)) throw new Error(`Basiskachel fehlt: ${id}`);
      [...profile.surfacePhases, ...profile.orbitPhases, ...profile.undergroundPhases].forEach(checkPhase);
    }
    document.bonuses.forEach(row => checkPhase(row.phase));
    for (const type of [...document.settings.fallbackBonusTypes, ...document.profiles.flatMap(row => row.bonusTypes)])
      if (!this.bonuses.has(type)) throw new Error(`Bonusphase fehlt: ${type}`);

  }
  normalize(tileId: number | string): number {
    const tile = this.tiles.get(String(tileId));
    if (!tile || tile.surfaceTypeId === null) throw new Error(`Numerischer Feldtyp fehlt: ${tileId}`);
    return tile.surfaceTypeId;
  }
}
