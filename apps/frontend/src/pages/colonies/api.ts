import { api } from '../../services/api';
import type {
  ColonyBuildingPreviewDto,
  ColonyEnvironmentScanDto,
  ColonyTelescopeDto,
  ColonyTelescopeScanDto,
  CommodityLocationsDto,
} from '@swuniverse/shared';
import type {
  BuildingDef,
  BuildingMassActionMode,
  BuildingMassActionResult,
  BuildingRepairPreview,
  BuildingRepairResult,
  Colony,
  ColonyField,
  CommodityDef,
  FieldCategoriesSummary,
  ShipClassDef,
  ShipModuleSelection,
  TerraformingDef,
} from './types';

export const colonyApi = {
  fetchColonies: () => api.get<Colony[]>('/colonies'),
  fetchColonyDetail: (id: number) => api.get<Colony>(`/colonies/${id}`),
  fetchEnvironmentScan: (colonyId: number) =>
    api.get<ColonyEnvironmentScanDto>(`/colonies/${colonyId}/environment-scan`),
  fetchTelescope: (
    colonyId: number,
    centerX?: number,
    centerY?: number,
    targetX?: number,
    targetY?: number,
  ) => {
    const params = new URLSearchParams();
    if (centerX != null) params.set('centerX', String(centerX));
    if (centerY != null) params.set('centerY', String(centerY));
    if (targetX != null) params.set('targetX', String(targetX));
    if (targetY != null) params.set('targetY', String(targetY));
    const query = params.size ? `?${params}` : '';
    return api.get<ColonyTelescopeDto>(`/colonies/${colonyId}/telescope${query}`);
  },
  scanTelescope: (colonyId: number, targetX: number, targetY: number) =>
    api.post<ColonyTelescopeScanDto>(`/colonies/${colonyId}/telescope/scan`, {
      targetX,
      targetY,
    }),
  fetchCommodityLocations: (colonyId: number, commodityId: number) =>
    api.get<CommodityLocationsDto>(
      `/colonies/${colonyId}/commodity-locations/${commodityId}`,
    ),
  fetchCommodities: () => api.get<CommodityDef[]>('/colonies/commodities/all'),
  fetchAvailableBuildings: (colonyId?: number) =>
    api.get<BuildingDef[]>(
      colonyId != null
        ? `/colonies/buildings/available?colonyId=${colonyId}`
        : '/colonies/buildings/available',
    ),
  fetchAllBuildings: () => api.get<BuildingDef[]>('/colonies/buildings/all'),
  fetchTerraforming: () =>
    api.get<TerraformingDef[]>('/colonies/terraforming/all'),
  fetchFieldCategories: () =>
    api.get<FieldCategoriesSummary>('/colonies/field-categories'),
  fetchShipClasses: () => api.get<ShipClassDef[]>('/spacecraft/classes'),

  renameColony: (colonyId: number, name: string) =>
    api.put(`/colonies/${colonyId}`, { name }),
  setPopulationLimit: (colonyId: number, limit: number) =>
    api.post(`/colonies/${colonyId}/population-limit`, { limit }),
  setImmigration: (colonyId: number, enabled: boolean) =>
    api.post(`/colonies/${colonyId}/immigration`, { enabled }),
  setColonyMessage: (colonyId: number, message: string | null) =>
    api.post(`/colonies/${colonyId}/message`, { message }),

  activateBuildings: (
    colonyId: number,
    mode: BuildingMassActionMode,
    options: { fieldIndexes?: number[]; commodityId?: number } = {},
  ) =>
    api.post<BuildingMassActionResult, unknown>(
      `/colonies/${colonyId}/buildings/activate`,
      {
        mode,
        ...options,
      },
    ),
  deactivateBuildings: (
    colonyId: number,
    mode: BuildingMassActionMode,
    options: { fieldIndexes?: number[]; commodityId?: number } = {},
  ) =>
    api.post<BuildingMassActionResult, unknown>(
      `/colonies/${colonyId}/buildings/deactivate`,
      {
        mode,
        ...options,
      },
    ),
  fetchBuildingPreview: (
    colonyId: number,
    buildingId: number,
    fieldIndex?: number,
  ) =>
    api.get<ColonyBuildingPreviewDto>(
      `/colonies/${colonyId}/buildings/${buildingId}/preview${fieldIndex == null ? '' : `?fieldIndex=${fieldIndex}`}`,
    ),
  fetchBuildingRepairPreview: (colonyId: number, fieldIndexes?: number[]) => {
    const query = fieldIndexes?.length
      ? `?fieldIndexes=${fieldIndexes.join(',')}`
      : '';
    return api.get<BuildingRepairPreview>(
      `/colonies/${colonyId}/buildings/repair-preview${query}`,
    );
  },
  repairDamagedBuildings: (colonyId: number, fieldIndexes?: number[]) =>
    api.post<BuildingRepairResult, unknown>(
      `/colonies/${colonyId}/buildings/repair-damaged`,
      { fieldIndexes },
    ),
  repairBuilding: (colonyId: number, fieldIndex: number) =>
    api.post<ColonyField, Record<string, never>>(
      `/colonies/${colonyId}/fields/${fieldIndex}/repair`,
      {},
    ),
  buildBuilding: (
    colonyId: number,
    fieldIndex: number,
    buildingId: number,
    activateAfterBuild = true,
  ) =>
    api.post(`/colonies/${colonyId}/build`, {
      fieldIndex,
      buildingId,
      activateAfterBuild,
    }),
  demolishBuilding: (colonyId: number, fieldIndex: number) =>
    api.delete(`/colonies/${colonyId}/fields/${fieldIndex}/building`),
  setActivateAfterBuild: (
    colonyId: number,
    fieldIndex: number,
    activateAfterBuild: boolean,
  ) =>
    api.patch(
      `/colonies/${colonyId}/fields/${fieldIndex}/activate-after-build`,
      { activateAfterBuild },
    ),
  toggleBuilding: (colonyId: number, fieldIndex: number) =>
    api.post(`/colonies/${colonyId}/fields/${fieldIndex}/toggle`, {}),
  terraformField: (
    colonyId: number,
    fieldIndex: number,
    terraformingId: string,
  ) =>
    api.post(`/colonies/${colonyId}/fields/${fieldIndex}/terraform`, {
      terraformingId,
    }),

  buildShip: (
    colonyId: number,
    shipClassId: number,
    name: string,
    moduleSelections?: ShipModuleSelection[],
    buildPlanName?: string,
  ) =>
    api.post(`/colonies/${colonyId}/build-ship`, {
      shipClassId,
      name,
      moduleSelections,
      buildPlanName,
    }),
  queueShipRepair: (colonyId: number, shipId: number) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/repair-queue`, {}),
  queueShipRetrofit: (
    colonyId: number,
    shipId: number,
    moduleSelections: ShipModuleSelection[],
    buildPlanName?: string,
  ) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/retrofit-queue`, {
      moduleSelections,
      buildPlanName,
    }),
  cancelShipyardQueue: (colonyId: number, queueId: number) =>
    api.delete(`/colonies/${colonyId}/shipyard-queue/${queueId}`),

  startFabrication: (
    colonyId: number,
    itemKey: string,
    queueType: 'MODULE' | 'TORPEDO',
    buildingFunctionId: number,
    amount = 1,
  ) =>
    api.post(`/colonies/${colonyId}/fabrication-queue`, {
      itemKey,
      queueType,
      amount,
      buildingFunctionId,
    }),
  startFabricationBatch: (
    colonyId: number,
    buildingFunctionId: number,
    items: Array<{ itemKey: string; amount: number }>,
  ) =>
    api.post<{
      items: Array<{
        itemKey: string;
        requested: number;
        accepted: number;
        message: string;
      }>;
      message: string;
    }>(`/colonies/${colonyId}/fabrication-queue/batch`, {
      buildingFunctionId,
      items,
    }),
  fetchCommodityTotals: (colonyId: number, commodityIds: number[]) =>
    api.get<Record<number, number>>(
      `/colonies/${colonyId}/commodity-totals?ids=${commodityIds.join(',')}`,
    ),
  cancelFabrication: (colonyId: number, queueId: number, amount?: number) =>
    api.delete(
      `/colonies/${colonyId}/fabrication-queue/${queueId}${
        amount != null ? `?amount=${amount}` : ''
      }`,
    ),

  queueCrewTraining: (colonyId: number, amount: number) =>
    api.post(`/colonies/${colonyId}/crew-training`, { amount }),
  assignCrewToShip: (colonyId: number, shipId: number, amount: number) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/crew/assign`, { amount }),
  unassignCrewFromShip: (colonyId: number, shipId: number, amount: number) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/crew/unassign`, { amount }),

  landShip: (colonyId: number, shipId: number) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/land`, {}),
  disassembleShip: (colonyId: number, shipId: number) =>
    api.post(`/colonies/${colonyId}/ships/${shipId}/disassemble`, {}),

  buildAirfieldRump: (colonyId: number, shipClassId: number, amount: number) =>
    api.post(`/colonies/${colonyId}/hangar/build-rump`, {
      shipClassId,
      amount,
    }),
  startHangarShip: (colonyId: number, shipClassId: number, name?: string) =>
    api.post(`/colonies/${colonyId}/hangar/start-ship`, { shipClassId, name }),

  loadShields: (colonyId: number, amount: number) =>
    api.post(`/colonies/${colonyId}/shields/load`, { amount }),
  setShieldFrequency: (colonyId: number, frequency: number) =>
    api.post(`/colonies/${colonyId}/shields/frequency`, { frequency }),
  setDefenseTorpedoType: (colonyId: number, torpedoTypeId: number | null) =>
    api.post(`/colonies/${colonyId}/defense/torpedo-type`, { torpedoTypeId }),
};
