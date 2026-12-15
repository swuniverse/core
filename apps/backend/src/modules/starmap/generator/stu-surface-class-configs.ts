// Typed DB surface-generation profiles. Historical inputs live under migrations/support.

export interface StuSurfacePhaseConfig {
  mode: string;
  description: string;
  num: number;
  from: number[];
  to: number[];
  adjacent: number[];
  noadjacent: number[];
  noadjacentlimit: number;
  fragmentation: number;
}

export type BonusType =
  | 'AENERGY'
  | 'SENERGY'
  | 'WENERGY'
  | 'HABITAT'
  | 'ORE'
  | 'DEUTERIUM'
  | 'SUPER'
  | 'ANYRESOURCE'
  | 'QUALITY';

export interface StuSurfaceClassConfig {
  classId: number;
  name: string;
  width: number;
  surfaceHeight: number;
  hasOrbit: boolean;
  hasUnderground: boolean;
  surfaceBaseField: number;
  orbitBaseField: number;
  undergroundBaseField: number;
  surfacePhases: StuSurfacePhaseConfig[];
  orbitPhases: StuSurfacePhaseConfig[];
  undergroundPhases: StuSurfacePhaseConfig[];
  bonusTypes: BonusType[];
}
