export * from './sandbox.js';
export * from './building-preview.js';
import type { AnomalyViewDto } from '../starmap/anomalies.js';
export * from './asteroid.js';
export * from './dome.js';
export * from './wreck.js';
export * from './solar-buildings.js';
export * from './telescope.js';
export * from './production-boost.js';
export * from './bonus-marker-yield.js';
export * from './field-yield.js';
export * from './terrain-names.js';

export type ColonyTickEventType =
  | 'BUILDING_DEACTIVATED'
  | 'STORAGE_FULL'
  | 'BUILDING_FINISHED'
  | 'TERRAFORMING_FINISHED'
  | 'DOME_FINISHED'
  | 'WRECK_REPAIRED'
  | 'CREW_LIMIT_EXCEEDED';

export interface ColonyTickEvent {
  type: ColonyTickEventType;
  fieldIndex?: number;
  buildingId?: number | null;
  buildingName?: string;
  /** Geoengineering: terrain names before and after, and the name of the measure. */
  fromTerrain?: string;
  toTerrain?: string;
  measure?: string;
  commodityId?: number;
  reason?: string;
  activated?: boolean;
  reactivatedCount?: number;
  amount?: number;
}

export interface ColonyTickReportPayload {
  colonyId: number;
  tick: number;
  events: ColonyTickEvent[];
}

export interface ColonyEventDto {
  id: number;
  colonyId?: number;
  userId?: number;
  type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  payload?: Record<string, unknown>;
  tickId?: number | null;
  readAt?: string | null;
  createdAt: string;
}

export interface ShipModuleSelection {
  slotId: string;
  commodityId: number;
}

export interface ColonyEnvironmentScanDto {
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  fields: Array<{
    x: number;
    y: number;
    fieldTypeId: number;
    fieldTypeName: string;
    celestialObject: {
      id: number;
      name: string | null;
      objectType: number;
      classId: number | null;
    } | null;
  }>;
  signatures: Array<{ x: number; y: number; visibleCount: number }>;
  sectorSignatures: Array<{
    spacecraftId: number;
    shipClassId: number | null;
    shipClassName: string | null;
    spacecraftName: string | null;
    fromDirection: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST' | null;
    toDirection: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST' | null;
    isCloaked: boolean;
    createdAt: string;
  }>;
  fadedSignatures: { uncloaked: number; cloaked: number };
  colonyShields: Array<{
    colonyId: number;
    x: number;
    y: number;
    shielded: boolean;
  }>;
  anomalies: Array<AnomalyViewDto & { x: number; y: number }>;
}

export interface CommodityLocationsDto {
  commodityId: number;
  commodityName: string;
  colonies: Array<{
    colonyId: number;
    colonyName: string;
    colonyClassId: number;
    amount: number;
  }>;
  spacecraft: Array<{
    spacecraftId: number;
    spacecraftName: string;
    shipClassId: number;
    shipClassKey: string | null;
    entityType: 'SHIP' | 'STATION';
    amount: number;
  }>;
}
export * from './conversion.js';
export * from './crew-formula.js';
