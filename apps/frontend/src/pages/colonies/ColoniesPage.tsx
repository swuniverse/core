import { tutorialEvent } from '../../components/tutorial/useTutorial';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type {
  ColonyBuildingPreviewDto,
  ColonyEnvironmentScanDto,
} from '@swuniverse/shared';
import { useToast } from '../../components/Toast';
import { ActionResult, useActionResult } from '../../components/ActionResult';
import { PageHeader } from '../../components/PageHeader';
import { colonyApi } from './api';
import { api } from '../../services/api';
import type {
  BuildingDef,
  BuildingMassActionResult,
  BuildingRepairPreview,
  BuildingRepairResult,
  Colony,
  ColonyField,
  ColonyFieldUpgrade,
  ColonyStorageItem,
  CommodityDef,
  FieldCategoriesSummary,
  HangarRefitShip,
  ShipClassDef,
  ShipModuleSelection,
  TerraformingDef,
} from './types';
import { ColonyFieldDialog } from './components/ColonyFieldDialog';
import { ColonyOverview } from './components/ColonyOverview';
import { PanelInfo } from './components/PanelInfo';
import { useSwuColonyEcosystem } from './useSwuColonyEcosystem';
import { PanelBuild } from './components/PanelBuild';
import { PanelShipyard } from './components/PanelShipyard';
import { PanelDefense } from './components/PanelDefense';
import { PanelSettings } from './components/PanelSettings';
import { PanelBuildingManagement } from './components/PanelBuildingManagement';
import {
  PanelFabrication,
  type FabricationBatchResult,
} from './components/PanelFabrication';
import { PanelCrew } from './components/PanelCrew';
import { PanelHangar } from './components/PanelHangar';
import { PanelOrbit } from './components/PanelOrbit';
import { PanelWaste } from './components/PanelWaste';
import { PanelTelescope } from './components/PanelTelescope';
import { ColonyContextPanel } from './components/ColonyContextPanel';
import { ColonyCommandBar } from './components/ColonyCommandBar';
import { ColonySandboxPanel } from './components/ColonySandboxPanel';
import { ColonyMap, colonyFieldTimeState } from './components/ColonyMap';
import { HangarDock } from './components/HangarDock';
import { SupplyDock } from './components/SupplyDock';
import { CommodityLocationsDialog } from './components/CommodityLocationsDialog';
import { ColonyPrimaryNav } from './components/ColonyPrimaryNav';
import { BuildInspector } from './components/BuildInspector';
import type { FloatingPanelPosition } from './components/FloatingPanel';
import {
  FIGHTER_YARD_FUNCTION_ID,
  getFabricationMenuKind,
  SHIELD_BATTERY_FUNCTION_ID,
  SHIELD_GENERATOR_FUNCTION_ID,
} from './colony-navigation';
import type { ColonyContextView, ColonyMainView } from './colony-navigation';
import {
  buildingAllowedOnField,
  formatSignedAmount,
  getEffectiveBuildingForField,
  terrainName,
} from './utils';
import { useSocket } from '../../hooks/use-socket';
import { useAuthStore } from '../../stores/auth.store';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : t('Aktion fehlgeschlagen');
const DAYLIGHT_REFRESH_MS = 60_000;

const getStorageCommodityLabel = (
  commodityMap: Record<number, CommodityDef>,
  detail: Colony['detailV2'],
  commodityId: number,
) =>
  commodityMap[commodityId]?.name ||
  commodityMap[commodityId]?.nameShort ||
  detail?.inventory.find((item) => item.commodityId === commodityId)?.name ||
  detail?.productionDeltas.find((item) => item.commodityId === commodityId)
    ?.name ||
  t('Ware #{{commodityId}}', { commodityId });

const buildStorageRows = (
  colony: Colony,
  commodityMap: Record<number, CommodityDef>,
) => {
  const rows = new Map<number, ColonyStorageItem>();
  for (const item of colony.storage ?? []) {
    const commodity = commodityMap[item.commodityId];
    if (
      item.amount > 0 &&
      commodity?.visible !== false &&
      commodity?.type !== 2
    )
      rows.set(item.commodityId, item);
  }
  for (const item of colony.detailV2?.inventory ?? []) {
    const commodity = commodityMap[item.commodityId];
    if (
      item.amount <= 0 ||
      rows.has(item.commodityId) ||
      commodity?.visible === false ||
      commodity?.type === 2
    )
      continue;
    rows.set(item.commodityId, {
      id: item.id,
      commodityId: item.commodityId,
      amount: item.amount,
    });
  }
  for (const item of colony.detailV2?.productionDeltas ?? []) {
    if (
      item.amount === 0 ||
      rows.has(item.commodityId) ||
      !commodityMap[item.commodityId]?.isSaveable
    )
      continue;
    rows.set(item.commodityId, {
      id: -item.commodityId,
      commodityId: item.commodityId,
      amount: 0,
    });
  }
  return Array.from(rows.values()).sort((a, b) => {
    const sortDiff =
      (commodityMap[a.commodityId]?.sort ?? a.commodityId) -
      (commodityMap[b.commodityId]?.sort ?? b.commodityId);
    if (sortDiff !== 0) return sortDiff;
    return getStorageCommodityLabel(
      commodityMap,
      colony.detailV2,
      a.commodityId,
    ).localeCompare(
      getStorageCommodityLabel(commodityMap, colony.detailV2, b.commodityId),
      'de',
    );
  });
};

const isHeadquartersField = (field: ColonyField) =>
  field.buildingId != null &&
  [1, 800300535, 800300537].includes(field.buildingId);

const isContextViewAvailable = (
  view: ColonyContextView,
  detail: Colony['detailV2'],
) => {
  if (!view || !detail) return false;
  if (view === 'orbit-management') return true;
  if (view === 'waste') return detail.waste?.canDiscard === true;

  const groups = detail.featureAccess?.functions.groups;
  if (!groups) return false;
  const active = (group: string) =>
    (groups[group]?.activeFunctionIds.length ?? 0) > 0;

  switch (view) {
    case 'hangar':
      return active('airfield');
    case 'shipyard':
      return (
        active('shipyards') ||
        (groups.airfield?.presentFunctionIds.length ?? 0) > 0 ||
        (groups.shipyards?.presentFunctionIds.length ?? 0) > 0
      );
    case 'fabrication':
      return active('fabrication') || active('fabricationSupport');
    case 'defense':
      return active('defense');
    case 'telescope':
      return (
        detail.featureAccess?.functions.present.some((fn) => fn.id === 800400023) ??
        false
      );
  }
};

// ─── Page ────────────────────────────────────────────────────

export function ColoniesPage() {
  const toast = useToast();
  const actionResult = useActionResult();
  // Single-line confirmations stay toasts; multi-line results go to the Meldungsbox.
  const showActionMessage = (message: string) => {
    const lines = message.split('\n');
    if (lines.length > 1) actionResult.show(lines);
    else toast.info(message);
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const [colonies, setColonies] = useState<Colony[]>([]);
  const [selected, setSelected] = useState<Colony | null>(null);
  const [commodities, setCommodities] = useState<CommodityDef[]>([]);
  const [buildingDefs, setBuildingDefs] = useState<BuildingDef[]>([]);
  const [allBuildingDefs, setAllBuildingDefs] = useState<BuildingDef[]>([]);
  const [shipClasses, setShipClasses] = useState<ShipClassDef[]>([]);
  const [fieldCategories, setFieldCategories] =
    useState<FieldCategoriesSummary>({ tiles: {}, anyCategories: [] });
  const [terraformingDefs, setTerraformingDefs] = useState<TerraformingDef[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [environmentScan, setEnvironmentScan] =
    useState<ColonyEnvironmentScanDto | null>(null);
  const [environmentScanError, setEnvironmentScanError] = useState<
    string | null
  >(null);

  const detailRequestSequenceRef = useRef(0);
  const backgroundRequestRef = useRef(0);
  // Zuletzt angeforderte Ziel-Kolonie: Hintergrund-Refreshs (Socket/Tick) fuer
  // eine andere Kolonie duerfen eine laufende Navigation nicht ueberschreiben.
  const targetColonyIdRef = useRef<number | null>(null);
  // setSearchParams aendert in React Router 7 bei jeder URL-Aenderung seine
  // Identitaet; ueber eine Ref bleiben loadColonyDetail/loadInitial stabil,
  // sonst laeuft loadInitial erneut und springt zur Start-Kolonie zurueck.
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const initialSelectedIdRef = useRef(Number(searchParams.get('selected')));

  const loadColonyOverview = useCallback(async () => {
    const data = await colonyApi.fetchColonies();
    setColonies(data);
  }, []);

  const loadColonyDetail = useCallback(async (id: number, background = false) => {
    // A background reload never replaces a running foreground request, which also loads the scan.
    const requestSequence = background
      ? detailRequestSequenceRef.current
      : ++detailRequestSequenceRef.current;
    const backgroundRequest = background ? ++backgroundRequestRef.current : 0;
    targetColonyIdRef.current = id;
    const [detail, buildings] = await Promise.all([
      colonyApi.fetchColonyDetail(id),
      // Pro Kolonie gefiltert: nur Gebaeude, die hier (ggf. via Terraforming) baubar sind.
      colonyApi.fetchAvailableBuildings(id),
    ]);
    if (requestSequence !== detailRequestSequenceRef.current) return;
    if (background && backgroundRequest !== backgroundRequestRef.current) return;
    setBuildingDefs(buildings);
    // Unchanged data keeps its identity, so open panels keep the player's input.
    setSelected((current) =>
      background && JSON.stringify(current) === JSON.stringify(detail)
        ? current
        : detail,
    );
    if (background) return;
    setSearchParamsRef.current({ selected: String(id) }, { replace: true });
    setEnvironmentScan(null);
    setEnvironmentScanError(null);
    void colonyApi
      .fetchEnvironmentScan(id)
      .then((scan) => {
        if (requestSequence === detailRequestSequenceRef.current) {
          setEnvironmentScan(scan);
        }
      })
      .catch((error: unknown) => {
        if (requestSequence === detailRequestSequenceRef.current) {
          setEnvironmentScanError(errorMessage(error));
        }
      });
  }, []);

  const loadAvailableBuildings = useCallback(async (colonyId?: number) => {
    const buildings = await colonyApi.fetchAvailableBuildings(colonyId);
    setBuildingDefs(buildings);
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [
        comms,
        buildings,
        allBuildings,
        terraforming,
        categories,
        classes,
      ] = await Promise.all([
        colonyApi.fetchCommodities(),
        colonyApi.fetchAvailableBuildings(),
        colonyApi.fetchAllBuildings(),
        colonyApi.fetchTerraforming(),
        colonyApi.fetchFieldCategories(),
        colonyApi.fetchShipClasses(),
      ]);
      setCommodities(comms);
      setBuildingDefs(buildings);
      setAllBuildingDefs(allBuildings);
      setTerraformingDefs(terraforming);
      setFieldCategories(categories);
      setShipClasses(classes);
      await loadColonyOverview();
      const reqId = initialSelectedIdRef.current;
      if (reqId) await loadColonyDetail(reqId);
    } catch (error: unknown) {
      toastRef.current.error(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [loadColonyDetail, loadColonyOverview]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // URL ist Quelle der Wahrheit: Navigation auf /colonies (ohne ?selected)
  // bzw. auf eine andere Kolonie muss den lokalen State mitziehen.
  const urlSelectedId = Number(searchParams.get('selected')) || null;
  useEffect(() => {
    if (loading) return;
    if (!urlSelectedId) {
      if (selected) {
        detailRequestSequenceRef.current += 1;
        targetColonyIdRef.current = null;
        setSelected(null);
      }
    } else if (urlSelectedId !== selected?.id) {
      void loadColonyDetail(urlSelectedId).catch((error: unknown) =>
        toast.error(errorMessage(error)),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSelectedId, loading]);

  useLiveEffect((background) => {
    if (!background || loading) return;
    void loadColonyOverview().catch(() => undefined);
    const currentId = targetColonyIdRef.current ?? selected?.id;
    if (currentId) void loadColonyDetail(currentId, true).catch(() => undefined);
  }, []);

  useSocket('COLONY_UPDATED', (payload) => {
    void loadColonyOverview();

    let colonyId: unknown;
    if (payload && typeof payload === 'object' && 'colonyId' in payload) {
      colonyId = payload.colonyId;
    }

    const currentId = targetColonyIdRef.current ?? selected?.id;
    if (typeof colonyId !== 'number' || colonyId !== currentId) return;
    void loadColonyDetail(colonyId, true);
  });

  useSocket('SPACECRAFT_VISIBILITY_CHANGED', () => {
    const currentId = targetColonyIdRef.current ?? selected?.id;
    if (currentId) void loadColonyDetail(currentId, true);
  });

  useSocket('SPACECRAFT_EVENT', () => {
    const currentId = targetColonyIdRef.current ?? selected?.id;
    if (currentId) void loadColonyDetail(currentId, true);
  });

  useSocket('TICK', () => {
    void loadAvailableBuildings(targetColonyIdRef.current ?? selected?.id);
  });

  const goBack = () => {
    detailRequestSequenceRef.current += 1;
    targetColonyIdRef.current = null;
    setSelected(null);
    setSearchParams({}, { replace: true });
  };

  // ponytail: wraps async action, shows error toast on failure
  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    }
  };

  if (loading)
    return <div className="p-4 text-swu-muted text-xs">{t('Laden...')}</div>;

  if (!selected)
    return (
      <ColonyOverview
        colonies={colonies}
        commodities={commodities}
        onSelect={(id) => setSearchParams({ selected: String(id) })}
      />
    );

  return (
    <ColonyDetail
      actionResult={actionResult}
      colony={selected}
      commodities={commodities}
      buildingDefs={buildingDefs}
      allBuildingDefs={allBuildingDefs}
      fieldCategories={fieldCategories}
      shipClasses={shipClasses}
      terraformingDefs={terraformingDefs}
      environmentScan={environmentScan}
      environmentScanError={environmentScanError}
      onBack={goBack}
      onBuild={(fi, bi, activateAfterBuild) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/build`, {
            fieldIndex: fi,
            buildingId: bi,
            activateAfterBuild,
          });
          await tutorialEvent('colony.build.started');
          loadColonyDetail(selected.id);
        })
      }
      onUpgradeBuilding={(fi, ui) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/fields/${fi}/upgrade`, {
            upgradeId: ui,
          });
          loadColonyDetail(selected.id);
        })
      }
      onDemolish={(fi) =>
        act(async () => {
          await api.delete(`/colonies/${selected.id}/fields/${fi}/building`);
          loadColonyDetail(selected.id);
        })
      }
      onToggle={(fi) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/fields/${fi}/toggle`, {});
          loadColonyDetail(selected.id);
        })
      }
      onTerraform={(fi, ti) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/fields/${fi}/terraform`, {
            terraformingId: ti,
          });
          loadColonyDetail(selected.id);
        })
      }
      onBuildDome={(fi) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/fields/${fi}/dome`, {});
          loadColonyDetail(selected.id);
        })
      }
      onRepairWreck={(fi) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/fields/${fi}/repair-wreck`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onBuildShip={(
        sci,
        name,
        moduleSelections,
        buildPlanName,
        buildingFunctionId,
      ) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/build-ship`, {
            shipClassId: sci,
            name,
            moduleSelections,
            buildPlanName,
            buildingFunctionId,
          });
          loadColonyDetail(selected.id);
        })
      }
      onStartFabrication={(itemKey, queueType, buildingFunctionId, amount) =>
        act(async () => {
          const result = await api.post<{ message?: string }>(
            `/colonies/${selected.id}/fabrication-queue`,
            { itemKey, queueType, amount, buildingFunctionId },
          );
          if (result?.message) showActionMessage(result.message);
          loadColonyDetail(selected.id);
        })
      }
      onStartFabricationBatch={async (buildingFunctionId, items) => {
        const result = await colonyApi.startFabricationBatch(
          selected.id,
          buildingFunctionId,
          items,
        );
        loadColonyDetail(selected.id);
        return result;
      }}
      onCancelFabrication={(queueId, amount) =>
        act(async () => {
          await api.delete(
            `/colonies/${selected.id}/fabrication-queue/${queueId}${
              amount != null ? `?amount=${amount}` : ''
            }`,
          );
          loadColonyDetail(selected.id);
        })
      }
      onQueueCrewTraining={(amount) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/crew-training`, { amount });
          loadColonyDetail(selected.id);
        })
      }
      onCrewTransferred={() => loadColonyDetail(selected.id)}
      onDisassembleShip={(shipId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/ships/${shipId}/disassemble`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onDefendOrbitShip={(shipId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/orbit/ships/${shipId}/defend`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onBlockadeOrbitShip={(shipId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/orbit/ships/${shipId}/blockade`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onClearOrbitOrder={(shipId) =>
        act(async () => {
          await api.delete(
            `/colonies/${selected.id}/orbit/ships/${shipId}/order`,
          );
          loadColonyDetail(selected.id);
        })
      }
      onTransferOrbitShipShuttles={(shipId, items) =>
        act(async () => {
          const result = await api.post<{ message?: string }>(
            `/colonies/${selected.id}/orbit/ships/${shipId}/shuttles`,
            { items },
          );
          // Transfers are multi-step actions: always shown in the Meldungsbox.
          if (result?.message) actionResult.show(result.message.split('\n'));
          loadColonyDetail(selected.id);
        })
      }
      onQueueShipRepair={(shipId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/ships/${shipId}/repair-queue`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onQueueShipRetrofit={(
        shipId,
        moduleSelections,
        buildPlanName,
        buildingFunctionId,
      ) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/ships/${shipId}/retrofit-queue`,
            { moduleSelections, buildPlanName, buildingFunctionId },
          );
          loadColonyDetail(selected.id);
        })
      }
      onQueueLandedRetrofit={(ship, moduleSelections, buildPlanName, buildingFunctionId) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/hangar/retrofit-queue`, {
            shipClassId: ship.shipClassId, landedKey: ship.key ?? undefined, moduleSelections, buildPlanName, buildingFunctionId,
          });
          loadColonyDetail(selected.id);
        })
      }
      onCancelShipyardQueue={(queueId) =>
        act(async () => {
          await api.delete(
            `/colonies/${selected.id}/shipyard-queue/${queueId}`,
          );
          loadColonyDetail(selected.id);
        })
      }
      onReactivateShipyardQueue={(queueId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/shipyard-queue/${queueId}/reactivate`,
            {},
          );
          loadColonyDetail(selected.id);
        })
      }
      onCreateBuildplan={(shipClassId, name, moduleSelections) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/buildplans`, {
            shipClassId,
            name,
            moduleSelections,
          });
          loadColonyDetail(selected.id);
        })
      }
      // Not wrapped in act(): the panel shows the server text next to the rename form.
      onRenameBuildplan={async (planId, name) => {
        await api.patch(`/colonies/${selected.id}/buildplans/${planId}`, {
          name,
        });
        loadColonyDetail(selected.id);
      }}
      onDeleteBuildplan={(planId) =>
        act(async () => {
          await api.delete(`/colonies/${selected.id}/buildplans/${planId}`);
          loadColonyDetail(selected.id);
        })
      }
      onBuildFromBuildplan={(planId, name, buildingFunctionId) =>
        act(async () => {
          await api.post(
            `/colonies/${selected.id}/buildplans/${planId}/build`,
            { name, buildingFunctionId },
          );
          loadColonyDetail(selected.id);
        })
      }
      onBuildAirfieldRump={async (shipClassId, amount) => {
        // Errors surface in PanelHangar, which also shows the server message.
        const result = await api.post<{ message?: string }>(
          `/colonies/${selected.id}/hangar/build-rump`,
          { shipClassId, amount },
        );
        loadColonyDetail(selected.id);
        return result?.message;
      }}
      onStartHangarShip={(shipClassId, name, landedKey) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/hangar/start-ship`, {
            shipClassId,
            name,
            landedKey,
          });
          loadColonyDetail(selected.id);
        })
      }
      onLoadColonyShields={(amount) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/shields/load`, { amount });
          loadColonyDetail(selected.id);
        })
      }
      onSetShieldFrequency={(frequency) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/shields/frequency`, {
            frequency,
          });
          loadColonyDetail(selected.id);
        })
      }
      onSetDefenseTorpedoType={(torpedoTypeId) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/defense/torpedo-type`, {
            torpedoTypeId,
          });
          loadColonyDetail(selected.id);
        })
      }
      onRenameColony={(name) =>
        act(async () => {
          await api.put(`/colonies/${selected.id}`, { name });
          loadColonyDetail(selected.id);
        })
      }
      onSetPopulationLimit={(limit) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/population-limit`, {
            limit,
          });
          loadColonyDetail(selected.id);
        })
      }
      onSetImmigration={(enabled) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/immigration`, { enabled });
          loadColonyDetail(selected.id);
        })
      }
      onSetColonyMessage={(message) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/message`, { message });
          loadColonyDetail(selected.id);
        })
      }
      onGiveUpColony={(confirmation) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/give-up`, { confirmation });
          const data = await api.get<Colony[]>('/colonies');
          setColonies(data);
          setSelected(null);
          setSearchParams({}, { replace: true });
        })
      }
      onDiscardStorage={(items) =>
        act(async () => {
          await api.post(`/colonies/${selected.id}/storage/discard`, { items });
          loadColonyDetail(selected.id);
        })
      }
      onActivateBuildings={async (mode, options) => {
        try {
          const result = await colonyApi.activateBuildings(
            selected.id,
            mode,
            options,
          );
          loadColonyDetail(selected.id);
          return result;
        } catch (error: unknown) {
          toast.error(errorMessage(error));
          throw error;
        }
      }}
      onDeactivateBuildings={async (mode, options) => {
        try {
          const result = await colonyApi.deactivateBuildings(
            selected.id,
            mode,
            options,
          );
          loadColonyDetail(selected.id);
          return result;
        } catch (error: unknown) {
          toast.error(errorMessage(error));
          throw error;
        }
      }}
      onFetchRepairPreview={(fieldIndexes) =>
        colonyApi.fetchBuildingRepairPreview(selected.id, fieldIndexes)
      }
      onRepairBuilding={async (fieldIndex) => {
        const colonyId = selected.id;
        await colonyApi.repairBuilding(colonyId, fieldIndex);
        await loadColonyOverview();
        if (targetColonyIdRef.current === colonyId) {
          await loadColonyDetail(colonyId);
        }
      }}
      onSetActivateAfterBuild={async (fieldIndex, value) => {
        const colonyId = selected.id;
        await colonyApi.setActivateAfterBuild(colonyId, fieldIndex, value);
        if (targetColonyIdRef.current === colonyId) {
          await loadColonyDetail(colonyId);
        }
      }}
      onRepairDamagedBuildings={async () => {
        const colonyId = selected.id;
        const result = await colonyApi.repairDamagedBuildings(colonyId);
        await loadColonyOverview();
        if (targetColonyIdRef.current === colonyId) {
          await loadColonyDetail(colonyId);
        }
        return result;
      }}
    />
  );
}

// ─── Overview ────────────────────────────────────────────────

export function ColonyDetail({
  colony,
  commodities,
  buildingDefs: catalogBuildingDefs,
  allBuildingDefs: catalogAllBuildingDefs,
  fieldCategories,
  shipClasses,
  terraformingDefs,
  environmentScan,
  environmentScanError,
  onBack,
  actionResult,
  onBuild,
  onUpgradeBuilding,
  onDemolish,
  onToggle,
  onTerraform,
  onBuildDome,
  onRepairWreck,
  onBuildShip,
  onStartFabrication,
  onStartFabricationBatch,
  onCancelFabrication,
  onQueueCrewTraining,
  onCrewTransferred,
  onDisassembleShip,
  onDefendOrbitShip,
  onBlockadeOrbitShip,
  onClearOrbitOrder,
  onTransferOrbitShipShuttles,
  onQueueShipRepair,
  onQueueShipRetrofit,
  onQueueLandedRetrofit,
  onCancelShipyardQueue,
  onReactivateShipyardQueue,
  onCreateBuildplan,
  onRenameBuildplan,
  onDeleteBuildplan,
  onBuildFromBuildplan,
  onBuildAirfieldRump,
  onStartHangarShip,
  onLoadColonyShields,
  onSetShieldFrequency,
  onSetDefenseTorpedoType,
  onRenameColony,
  onSetPopulationLimit,
  onSetImmigration,
  onSetColonyMessage,
  onGiveUpColony,
  onDiscardStorage,
  onActivateBuildings,
  onDeactivateBuildings,
  onFetchRepairPreview,
  onRepairBuilding,
  onSetActivateAfterBuild,
  onRepairDamagedBuildings,
}: {
  actionResult: ReturnType<typeof useActionResult>;
  colony: Colony;
  commodities: CommodityDef[];
  buildingDefs: BuildingDef[];
  allBuildingDefs: BuildingDef[];
  fieldCategories: FieldCategoriesSummary;
  shipClasses: ShipClassDef[];
  terraformingDefs: TerraformingDef[];
  environmentScan?: ColonyEnvironmentScanDto | null;
  environmentScanError?: string | null;
  onBack: () => void;
  onBuild: (fi: number, bi: number, activateAfterBuild: boolean) => void;
  onUpgradeBuilding: (fi: number, ui: number) => Promise<void> | void;
  onDemolish: (fi: number) => Promise<void> | void;
  onToggle: (fi: number) => Promise<void> | void;
  onTerraform: (fi: number, ti: string) => Promise<void> | void;
  onBuildDome: (fi: number) => Promise<void> | void;
  onRepairWreck: (fi: number) => Promise<void> | void;
  onBuildShip: (
    sci: number,
    name: string,
    moduleSelections?: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onStartFabrication: (
    itemKey: string,
    queueType: 'MODULE' | 'TORPEDO',
    buildingFunctionId: number,
    amount: number,
  ) => Promise<void> | void;
  onStartFabricationBatch: (
    buildingFunctionId: number,
    items: Array<{ itemKey: string; amount: number }>,
  ) => Promise<FabricationBatchResult>;
  onCancelFabrication: (
    queueId: number,
    amount?: number,
  ) => Promise<void> | void;
  onQueueCrewTraining: (amount: number) => Promise<void> | void;
  /** Reloads the colony after a crew transfer (STU Transfer dialog). */
  onCrewTransferred: () => void;
  onDisassembleShip: (shipId: number) => Promise<void> | void;
  onDefendOrbitShip: (shipId: number) => Promise<void> | void;
  onBlockadeOrbitShip: (shipId: number) => Promise<void> | void;
  onClearOrbitOrder: (shipId: number) => Promise<void> | void;
  onTransferOrbitShipShuttles: (
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ) => Promise<void> | void;
  onQueueShipRepair: (shipId: number) => Promise<void> | void;
  onQueueLandedRetrofit: (
    ship: HangarRefitShip,
    moduleSelections: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onQueueShipRetrofit: (
    shipId: number,
    moduleSelections: ShipModuleSelection[],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onCancelShipyardQueue: (queueId: number) => Promise<void> | void;
  onReactivateShipyardQueue: (queueId: number) => Promise<void> | void;
  onCreateBuildplan: (
    shipClassId: number,
    name: string,
    moduleSelections?: ShipModuleSelection[],
  ) => Promise<void> | void;
  onRenameBuildplan: (planId: number, name: string) => Promise<void> | void;
  onDeleteBuildplan: (planId: number) => Promise<void> | void;
  onBuildFromBuildplan: (
    planId: number,
    name: string,
    buildingFunctionId?: number,
  ) => Promise<void> | void;
  onBuildAirfieldRump: (
    shipClassId: number,
    amount: number,
  ) => Promise<string | void> | string | void;
  onStartHangarShip: (
    shipClassId: number,
    name?: string,
    landedKey?: string,
  ) => Promise<void> | void;
  onLoadColonyShields: (amount: number) => Promise<void> | void;
  onSetShieldFrequency: (frequency: number) => Promise<void> | void;
  onSetDefenseTorpedoType: (commodityId: number | null) => Promise<void> | void;
  onRenameColony: (name: string) => Promise<void> | void;
  onSetPopulationLimit: (limit: number) => Promise<void> | void;
  onSetImmigration: (enabled: boolean) => Promise<void> | void;
  onSetColonyMessage: (message: string | null) => Promise<void> | void;
  onGiveUpColony: (confirmation: string) => Promise<void> | void;
  onDiscardStorage: (
    items: Array<{ commodityId: number; amount: number }>,
  ) => Promise<void> | void;
  onActivateBuildings: (
    mode: number,
    options: { fieldIndexes?: number[]; commodityId?: number },
  ) => Promise<BuildingMassActionResult>;
  onDeactivateBuildings: (
    mode: number,
    options: { fieldIndexes?: number[]; commodityId?: number },
  ) => Promise<BuildingMassActionResult>;
  onFetchRepairPreview?: (
    fieldIndexes?: number[],
  ) => Promise<BuildingRepairPreview>;
  onRepairBuilding?: (fieldIndex: number) => Promise<void> | void;
  onSetActivateAfterBuild?: (
    fieldIndex: number,
    activateAfterBuild: boolean,
  ) => Promise<void> | void;
  onRepairDamagedBuildings?: () => Promise<BuildingRepairResult>;
}) {
  const ecosystem = useSwuColonyEcosystem(colony.id);
  const [daylightNow, setDaylightNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ecosystem) return;
    const timer = window.setInterval(
      () => setDaylightNow(Date.now()),
      DAYLIGHT_REFRESH_MS,
    );
    return () => window.clearInterval(timer);
  }, [ecosystem]);
  // Solar-Gebaeude zeigen den echten Ertrag dieser Kolonie statt der Katalog-Pauschale.
  const solarEnergy = colony.detailV2?.solarEnergy;
  const withSolarOutput = (defs: BuildingDef[]) =>
    solarEnergy
      ? defs.map((b) =>
          b.id in solarEnergy ? { ...b, epsProc: solarEnergy[b.id] } : b,
        )
      : defs;
  const buildingDefs = useMemo(
    () => withSolarOutput(catalogBuildingDefs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalogBuildingDefs, solarEnergy],
  );
  const allBuildingDefs = useMemo(
    () => withSolarOutput(catalogAllBuildingDefs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalogAllBuildingDefs, solarEnergy],
  );
  const buildingMap = useMemo<Record<number, BuildingDef>>(
    () => Object.fromEntries(allBuildingDefs.map((b) => [b.id, b])),
    [allBuildingDefs],
  );
  const commodityMap = useMemo(
    () => Object.fromEntries(commodities.map((c) => [c.id, c])),
    [commodities],
  );
  const [selectedField, setSelectedField] = useState<ColonyField | null>(null);
  const [mainView, setMainView] = useState<ColonyMainView>('information');
  const user = useAuthStore((state) => state.user);
  const sandboxGranted = Boolean(
    user?.isAdmin || user?.permissions?.includes('COLONY_SANDBOX'),
  );
  const [sandboxMode, setSandboxMode] = useState(false);
  const sandboxColonyId = useRef(colony.id);
  useEffect(() => {
    if (sandboxColonyId.current !== colony.id) setSandboxMode(false);
    sandboxColonyId.current = colony.id;
  }, [colony.id]);
  const [contextView, setContextView] = useState<ColonyContextView>(null);
  const [hangarInitialView, setHangarInitialView] = useState<
    'actions' | 'build' | 'start'
  >('actions');
  const [hangarYard, setHangarYard] = useState<'airfield' | 'fighterYard'>(
    'airfield',
  );
  const [contextFunctionId, setContextFunctionId] = useState<number | null>(
    null,
  );
  const [buildPopupPosition, setBuildPopupPosition] =
    useState<FloatingPanelPosition>();
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingDef | null>(
    null,
  );
  const [deactivateAfterBuild, setDeactivateAfterBuild] = useState(false);
  const [buildFieldFilter, setBuildFieldFilter] = useState<ColonyField | null>(
    null,
  );
  const [buildCommodityFilterId, setBuildCommodityFilterId] = useState<
    number | null
  >(null);
  const [hoveredBuildField, setHoveredBuildField] =
    useState<ColonyField | null>(null);
  const [commodityLocations, setCommodityLocations] = useState<{
    commodityId: number;
    trigger: HTMLElement;
  } | null>(null);
  const commodityLocationsRequestSequenceRef = useRef(0);

  useEffect(() => {
    setSelectedBuilding(null);
    setHoveredBuildField(null);
    setDeactivateAfterBuild(false);
  }, [colony.id]);

  const detail = colony.detailV2;
  const shieldGenerators = (detail?.buildingManagement?.fields ?? [])
    .filter((field) =>
      field.functions?.some((buildingFunction) => buildingFunction.id === SHIELD_GENERATOR_FUNCTION_ID),
    )
    .map((field) => ({
      fieldIndex: field.fieldIndex,
      isActive: field.isActive,
      isBuilding: field.isBuilding,
    }));
  const currentEnergy = detail?.energy.current ?? colony.energy;
  const shield =
    detail?.defense?.shields.max != null &&
    detail.defense.shields.max > 0 &&
    detail.featureAccess?.functions.present.some((fn) =>
      [SHIELD_GENERATOR_FUNCTION_ID, SHIELD_BATTERY_FUNCTION_ID].includes(fn.id),
    )
      ? detail.defense.shields
      : undefined;
  const fieldUpgradeMap = useMemo(
    () =>
      Object.fromEntries(
        (detail?.buildingManagement?.fields ?? []).map((field) => [
          field.fieldIndex,
          'availableUpgrades' in field
            ? (field.availableUpgrades as ColonyFieldUpgrade[])
            : [],
        ]),
      ) as Record<number, ColonyFieldUpgrade[]>,
    [detail?.buildingManagement?.fields],
  );
  const fields = useMemo(
    () =>
      (colony.fields || []).map((field) => ({
        ...field,
        availableUpgrades:
          field.availableUpgrades ?? fieldUpgradeMap[field.fieldIndex] ?? [],
      })),
    [colony.fields, fieldUpgradeMap],
  );
  const storage = useMemo(
    () => buildStorageRows(colony, commodityMap),
    [colony, commodityMap],
  );
  const storageAmounts = useMemo(
    () =>
      Object.fromEntries([
        ...(detail?.inventory ?? []).map(
          (item) => [item.commodityId, item.amount] as const,
        ),
        ...(colony.storage ?? []).map(
          (item) => [item.commodityId, item.amount] as const,
        ),
      ]),
    [colony.storage, detail?.inventory],
  );

  const clearWorkspaceSelection = () => {
    setSelectedField(null);
    setSelectedBuilding(null);
    setBuildFieldFilter(null);
    setBuildCommodityFilterId(null);
    setHoveredBuildField(null);
  };

  const closeCommodityLocations = useCallback(() => {
    commodityLocationsRequestSequenceRef.current += 1;
    setCommodityLocations(null);
  }, []);

  const loadCommodityLocations = useCallback(
    async (commodityId: number) => {
      const requestSequence = commodityLocationsRequestSequenceRef.current;
      const result = await colonyApi.fetchCommodityLocations(
        colony.id,
        commodityId,
      );
      if (requestSequence !== commodityLocationsRequestSequenceRef.current) {
        throw new Error(t('Veraltete Lagerortanfrage'));
      }
      return result;
    },
    [colony.id],
  );

  const loadCommodityTotals = useCallback(
    (commodityIds: number[]) =>
      colonyApi.fetchCommodityTotals(colony.id, commodityIds),
    [colony.id],
  );

  const openCommodityLocations = useCallback(
    (commodityId: number, trigger: HTMLElement) => {
      commodityLocationsRequestSequenceRef.current += 1;
      setCommodityLocations({ commodityId, trigger });
    },
    [],
  );

  useEffect(() => {
    commodityLocationsRequestSequenceRef.current += 1;
    setCommodityLocations(null);
  }, [colony.id]);

  const handleMainViewChange = (view: ColonyMainView) => {
    closeCommodityLocations();
    setMainView(view);
    setContextFunctionId(null);
    setContextView(null);
    clearWorkspaceSelection();
  };

  const handleOpenContext = (view: ColonyContextView, functionId?: number) => {
    clearWorkspaceSelection();
    setContextFunctionId(functionId ?? null);
    setContextView(view);
  };

  const handleCloseContext = () => {
    handleMainViewChange('information');
  };

  useEffect(() => {
    setSelectedField((current) => {
      if (!current) return current;
      return (
        fields.find((field) => field.fieldIndex === current.fieldIndex) ?? null
      );
    });
  }, [fields]);

  useEffect(() => {
    if (contextView && !isContextViewAvailable(contextView, detail)) {
      setContextView(null);
      setMainView('information');
    }
  }, [contextView, detail]);

  const highlightedFields = useMemo(() => {
    if (!selectedBuilding) return new Set<number>();
    return new Set(
      fields
        .filter(
          (f) =>
            !f.terraformingId &&
            !isHeadquartersField(f) &&
            buildingAllowedOnField(selectedBuilding, f, fieldCategories),
        )
        .map((f) => f.fieldIndex),
    );
  }, [fields, selectedBuilding, fieldCategories]);

  const inspectorField =
    fields.find(
      (field) =>
        field.fieldIndex === hoveredBuildField?.fieldIndex &&
        highlightedFields.has(field.fieldIndex),
    ) ?? null;
  const previewBuildingId = selectedBuilding
    ? (inspectorField
        ? getEffectiveBuildingForField(
            selectedBuilding,
            inspectorField,
            buildingMap,
            fieldCategories.terrainBaseTypes,
          )
        : selectedBuilding
      ).id
    : null;
  const previewFieldIndex = inspectorField?.fieldIndex;
  const buildingPreviewKey = `${colony.id}:${previewBuildingId}:${previewFieldIndex ?? ''}`;
  const [buildingPreview, setBuildingPreview] = useState<
    | { key: string; status: 'loading' | 'error' }
    | { key: string; status: 'ready'; preview: ColonyBuildingPreviewDto }
    | null
  >(null);
  useEffect(() => {
    if (previewBuildingId == null) return;
    let stale = false;
    setBuildingPreview({ key: buildingPreviewKey, status: 'loading' });
    // Debounced: hovering across the map must not fire one request per field.
    const timer = setTimeout(() => {
      colonyApi
        .fetchBuildingPreview(colony.id, previewBuildingId, previewFieldIndex)
        .then((preview) => {
          if (!stale)
            setBuildingPreview({
              key: buildingPreviewKey,
              status: 'ready',
              preview,
            });
        })
        .catch(() => {
          if (!stale)
            setBuildingPreview({ key: buildingPreviewKey, status: 'error' });
        });
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [
    buildingPreviewKey,
    colony.id,
    previewBuildingId,
    previewFieldIndex,
    fields,
  ]);

  const replacementFields = useMemo(
    () =>
      new Set(
        fields
          .filter(
            (field) =>
              field.buildingId != null &&
              highlightedFields.has(field.fieldIndex),
          )
          .map((field) => field.fieldIndex),
      ),
    [fields, highlightedFields],
  );

  const getBuildPreviewTitle = (field: ColonyField): string | undefined => {
    if (!selectedBuilding) return undefined;

    const isBuildTarget = highlightedFields.has(field.fieldIndex);
    if (!isBuildTarget) return undefined;

    const previewBuilding = getEffectiveBuildingForField(
      selectedBuilding,
      field,
      buildingMap,
      fieldCategories.terrainBaseTypes,
    );
    const effects: string[] = [];
    const workerUsage = previewBuilding.bevUse || 0;
    const housing = previewBuilding.bevPro || 0;
    const energy = previewBuilding.epsProc || 0;

    if (workerUsage > 0) {
      effects.push(`${t('👤 Arbeiter')} -${workerUsage}`);
    }
    if (housing > 0) {
      effects.push(`${t('🏠 Wohnraum')} +${housing}`);
    }
    if (previewBuilding.bonuses.storage !== 0) {
      effects.push(
        `${t('📦 Lager')} ${formatSignedAmount(previewBuilding.bonuses.storage)}`,
      );
    }
    if (energy !== 0) {
      effects.push(`${t('⚡ Energie')} ${formatSignedAmount(energy)}/Tick`);
    }
    for (const production of previewBuilding.production) {
      const commodity = commodityMap[production.commodityId];
      effects.push(
        `${commodity?.nameShort || commodity?.name || t('Ware #{{commodityId}}', { commodityId: production.commodityId })} ${formatSignedAmount(production.amount)}/Tick`,
      );
    }

    return [
      t('Bauen: {{name}}', { name: previewBuilding.name }),
      field.buildingId
        ? t('Ersetzt: {{name}}', { name: buildingMap[field.buildingId]?.name ?? t('Gebäude #{{buildingId}}', { buildingId: field.buildingId }) })
        : undefined,
      previewBuilding.id !== selectedBuilding.id
        ? t('Bonusfeld-Version von {{name}}', { name: selectedBuilding.name })
        : undefined,
      effects.length ? t('Auswirkungen:') : undefined,
      ...effects.map((effect) => `  ${effect}`),
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleFieldClick = (field: ColonyField) => {
    if (contextView) return;

    if (selectedBuilding && highlightedFields.has(field.fieldIndex)) {
      if (field.buildingId) {
        const buildingName =
          buildingMap[field.buildingId]?.name ?? t('Gebäude #{{buildingId}}', { buildingId: field.buildingId });
        if (
          !window.confirm(
            t('Soll das Gebäude "{{buildingName}}" auf diesem Feld abgerissen werden?', { buildingName }),
          )
        ) {
          return;
        }
      }
      onBuild(field.fieldIndex, selectedBuilding.id, !deactivateAfterBuild);
      setHoveredBuildField(null);
      setSelectedField(null);
      return;
    }

    setSelectedField(field);
  };

  const orbitFields = fields
    .filter((f) => f.layer === 'ORBIT' || (!f.layer && f.fieldType >= 900))
    .sort((a, b) => a.fieldIndex - b.fieldIndex);
  const undergroundFields = fields
    .filter(
      (f) =>
        f.layer === 'UNDERGROUND' ||
        (!f.layer && f.fieldType >= 800 && f.fieldType < 900),
    )
    .sort((a, b) => a.fieldIndex - b.fieldIndex);
  const surfaceFields = fields
    .filter((f) => f.layer === 'SURFACE' || (!f.layer && f.fieldType < 800))
    .sort((a, b) => a.fieldIndex - b.fieldIndex);
  const surfaceWidth =
    detail?.surface?.width && detail.surface.width > 0
      ? detail.surface.width
      : 10;
  const timeStateForField = (field: ColonyField | null) =>
    field
      ? colonyFieldTimeState({
          field,
          ecosystem,
          orbitFields,
          surfaceFields,
          surfaceWidth,
          now: daylightNow,
        })
      : undefined;

  const renderContextView = () => {
    if (!contextView || !detail) return null;

    let title: string;
    let content: React.ReactNode;
    switch (contextView) {
      case 'orbit-management':
        title = t('Orbitalmanagement');
        content = (
          <PanelOrbit
            colonyId={colony.id}
            orbitShips={detail.orbitShips}
            orbitBlockers={detail.orbitBlockers}
            inventory={detail.inventory}
            commodityMap={commodityMap}
            onDisassembleShip={onDisassembleShip}
            onDefendShip={onDefendOrbitShip}
            onBlockadeShip={onBlockadeOrbitShip}
            onClearOrbitOrder={onClearOrbitOrder}
            onTransferShuttles={onTransferOrbitShipShuttles}
          />
        );
        break;
      case 'hangar':
        if (!detail.hangar) return null;
        title = t('Hangar');
        content = (
          <PanelHangar
            hangar={detail.hangar}
            key={`${hangarInitialView}-${hangarYard}`}
            initialView={hangarInitialView}
            yard={hangarYard}
            shipClasses={shipClasses}
            // Hull building and launching belong to the fighter yard; the hangar itself leads to all yards.
            onBack={() =>
              handleOpenContext('shipyard', hangarInitialView === 'actions' ? undefined : FIGHTER_YARD_FUNCTION_ID)
            }
            commodityMap={commodityMap}
            onBuildAirfieldRump={onBuildAirfieldRump}
            onStartHangarShip={onStartHangarShip}
          />
        );
        break;
      case 'shipyard':
        title = t('Werft');
        content = (
          <PanelShipyard
            key={contextFunctionId ?? 'overview'}
            initialYardFunctionId={contextFunctionId}
            hangar={
              (detail.featureAccess?.functions.groups.airfield
                ?.presentFunctionIds.length ?? 0) > 0 ||
              (detail.featureAccess?.functions.groups.fighterShipyards
                ?.presentFunctionIds.length ?? 0) > 0
                ? {
                    active: isContextViewAvailable('hangar', detail),
                    startableCount: (detail.hangar?.startable ?? []).reduce(
                      (sum, item) => sum + Math.max(0, item.amount),
                      0,
                    ),
                    onOpen: (view, yard) => {
                      setHangarInitialView(view ?? 'actions');
                      setHangarYard(yard ?? 'airfield');
                      handleOpenContext('hangar');
                    },
                  }
                : undefined
            }
            shipyard={detail.shipyard}
            shipClasses={shipClasses}
            queue={detail.shipBuildQueue ?? []}
            availableModules={detail.availableShipModules ?? []}
            availableCrew={detail.crew?.available ?? 0}
            availableEnergy={detail.energy?.current}
            storageAmounts={Object.fromEntries(
              storage.map((row) => [row.commodityId, row.amount]),
            )}
            commodityMap={commodityMap}
            orbitShips={detail.orbitShips}
            buildplans={detail.buildplans ?? []}
            onBuildShip={onBuildShip}
            onDisassembleShip={onDisassembleShip}
            onQueueShipRepair={onQueueShipRepair}
            onQueueShipRetrofit={onQueueShipRetrofit}
            hangarShips={detail.hangar?.refittable}
            onQueueLandedRetrofit={onQueueLandedRetrofit}
            onCancelShipyardQueue={onCancelShipyardQueue}
            onReactivateShipyardQueue={onReactivateShipyardQueue}
            onCreateBuildplan={onCreateBuildplan}
            onRenameBuildplan={onRenameBuildplan}
            onDeleteBuildplan={onDeleteBuildplan}
            onBuildFromBuildplan={onBuildFromBuildplan}
          />
        );
        break;
      case 'fabrication': {
        const fabKind = getFabricationMenuKind(contextFunctionId);
        title =
          fabKind === 'component'
            ? t('Komponentenbaumenü')
            : fabKind === 'torpedo'
              ? t('Torpedobau')
              : t('Modulbaumenü');
        content = (
          <PanelFabrication
            key={contextFunctionId ?? 'all'}
            functionId={contextFunctionId}
            catalog={detail.fabricationCatalog ?? []}
            queue={detail.fabricationQueue ?? []}
            activeFunctionIds={detail.activeFabricationFunctionIds ?? []}
            commodityMap={commodityMap}
            storageAmounts={Object.fromEntries(
              storage.map((row) => [row.commodityId, row.amount]),
            )}
            energy={detail.energy?.current}
            buildplans={detail.buildplans ?? []}
            shipClasses={shipClasses}
            shipClassLayouts={detail.shipyard?.shipClassLayouts ?? []}
            loadTotals={loadCommodityTotals}
            onOpenCommodityLocations={openCommodityLocations}
            onStartFabrication={onStartFabrication}
            onStartFabricationBatch={onStartFabricationBatch}
            onCancelFabrication={onCancelFabrication}
          />
        );
        break;
      }
      case 'defense':
        if (!detail.defense) return null;
        title = t('Verteidigung');
        content = (
          <PanelDefense
            defense={detail.defense}
            inventory={detail.inventory}
            shieldGenerators={shieldGenerators}
            onToggleShieldGenerator={onToggle}
            onLoadColonyShields={onLoadColonyShields}
            onSetShieldFrequency={onSetShieldFrequency}
            onSetDefenseTorpedoType={onSetDefenseTorpedoType}
          />
        );
        break;
      case 'waste':
        title = t('Müllverbrennung');
        content = (
          <PanelWaste detail={detail} onDiscardStorage={onDiscardStorage} />
        );
        break;
      case 'telescope':
        title = t('Hyperraum-Teleskop');
        content = <PanelTelescope colonyId={colony.id} />;
        break;
    }

    return (
      <ColonyContextPanel title={title} onBack={handleCloseContext}>
        {content}
      </ColonyContextPanel>
    );
  };

  const modeSwitch = sandboxGranted && (
    <div
      role="group"
      aria-label={t('Kolonieansicht')}
      className="flex gap-2 text-xs"
    >
      <button
        className="rounded border border-swu-border px-2 py-1"
        aria-pressed={!sandboxMode}
        onClick={() => setSandboxMode(false)}
      >
        {t('Kolonie')}
      </button>
      <button
        className="rounded border border-swu-border px-2 py-1"
        aria-pressed={sandboxMode}
        onClick={() => setSandboxMode(true)}
      >
        {t('Sandbox')}
      </button>
    </div>
  );
  if (sandboxGranted && sandboxMode) {
    return (
      <div className="space-y-2">
        <ColonyCommandBar colony={colony} onBack={onBack} />
        {modeSwitch}
        <ColonySandboxPanel
          terrainBaseTypes={fieldCategories.terrainBaseTypes}
          key={colony.id}
          colonyId={colony.id}
          buildingMap={buildingMap}
          commodityMap={commodityMap}
          terraformingDefs={terraformingDefs}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <PageHeader
        segments={[
          { label: t('Kolonien'), to: '/colonies' },
          { label: colony.name },
        ]}
      />
      <ColonyCommandBar colony={colony} onBack={onBack} />
      <ActionResult
        messages={actionResult.messages}
        onClose={actionResult.clear}
      />
      {modeSwitch}

      <ColonyPrimaryNav
        activeView={mainView}
        onViewChange={handleMainViewChange}
      />

      {/* Main: Map-first Leitstand */}
      <div className="grid gap-3 xl:grid-cols-[minmax(560px,720px)_minmax(360px,1fr)]">
        <div aria-label={t('Koloniefelder')} className="min-w-0 space-y-3">
          <ColonyMap
            terrainBaseTypes={fieldCategories.terrainBaseTypes}
            ecosystem={ecosystem}
            daylightNow={daylightNow}
            surfaceWidth={detail?.surface?.width}
            orbitFields={orbitFields}
            surfaceFields={surfaceFields}
            undergroundFields={undergroundFields}
            selectedField={selectedField}
            highlightedFields={highlightedFields}
            replacementFields={replacementFields}
            isBuildMode={!!selectedBuilding}
            selectedBuilding={selectedBuilding}
            buildingMap={buildingMap}
            getBuildPreviewTitle={getBuildPreviewTitle}
            energy={{
              current: detail?.energy.current ?? colony.energy,
              max: detail?.energy.max ?? colony.energyMax,
              delta: detail?.energy.delta,
            }}
            shield={shield}
            onFieldClick={handleFieldClick}
            onFieldMouseEnter={(field) => {
              if (highlightedFields.has(field.fieldIndex))
                setHoveredBuildField(field);
            }}
            onFieldMouseLeave={() => undefined}
          />
          <SupplyDock
            storage={storage}
            detail={detail}
            commodityMap={commodityMap}
            onOpenCommodityLocations={(commodityId, trigger) => {
              commodityLocationsRequestSequenceRef.current += 1;
              setCommodityLocations({ commodityId, trigger });
            }}
          />
          <HangarDock
            hangar={detail?.hangar}
            onOpenHangar={
              isContextViewAvailable('hangar', detail)
                ? () => {
                    setHangarInitialView('start');
                    setHangarYard('airfield');
                    handleOpenContext('hangar');
                  }
                : undefined
            }
          />
        </div>

        <div className="min-w-0 space-y-3">
          {!contextView && mainView === 'information' && (
            <PanelInfo
              colony={colony}
              detail={detail}
              ecosystem={ecosystem}
              environmentScan={environmentScan ?? null}
              environmentScanError={environmentScanError ?? null}
              onOpenOrbitManagement={() =>
                handleOpenContext('orbit-management')
              }
              orbitProps={{
                commodityMap,
                onDisassembleShip,
                onDefendShip: onDefendOrbitShip,
                onBlockadeShip: onBlockadeOrbitShip,
                onClearOrbitOrder,
                onTransferShuttles: onTransferOrbitShipShuttles,
              }}
            />
          )}
          {renderContextView()}
          {!contextView && mainView === 'build' && (
            <PanelBuild
              fieldCategories={fieldCategories}
              buildingDefs={buildingDefs}
              fields={fields}
              storage={storage}
              energy={currentEnergy}
              commodityMap={commodityMap}
              selectedBuilding={selectedBuilding}
              fieldFilter={
                buildFieldFilter
                  ? {
                      field: buildFieldFilter,
                      label: terrainName(buildFieldFilter),
                    }
                  : null
              }
              fieldFilterTimeState={timeStateForField(buildFieldFilter)}
              commodityFilterId={buildCommodityFilterId}
              onClearFieldFilter={() => setBuildFieldFilter(null)}
              onClearCommodityFilter={() => setBuildCommodityFilterId(null)}
              onSelectBuilding={(b, position) => {
                setBuildPopupPosition(position);
                setHoveredBuildField(null);
                if (selectedBuilding?.id === b.id) setSelectedBuilding(null);
                else {
                  setSelectedBuilding(b);
                  setDeactivateAfterBuild(false);
                  setSelectedField(null);
                }
              }}
            />
          )}
          {!contextView &&
            mainView === 'building-control' &&
            detail?.buildingManagement && (
              <PanelBuildingManagement
                management={detail.buildingManagement}
                colonyId={colony.id}
                commodityMap={commodityMap}
                energyAvailable={currentEnergy}
                storageAmounts={storageAmounts}
                onActivate={onActivateBuildings}
                onDeactivate={onDeactivateBuildings}
                onFetchRepairPreview={
                  onFetchRepairPreview
                    ? () => onFetchRepairPreview()
                    : undefined
                }
                onRepairDamaged={onRepairDamagedBuildings}
              />
            )}
          {!contextView && mainView === 'settings' && detail && (
            <PanelSettings
              colonyName={colony.name}
              population={detail.population}
              options={detail.options}
              onRenameColony={onRenameColony}
              onSetPopulationLimit={onSetPopulationLimit}
              onSetImmigration={onSetImmigration}
              onSetColonyMessage={onSetColonyMessage}
              onGiveUpColony={onGiveUpColony}
            />
          )}
          {!contextView &&
            mainView === 'social' &&
            (detail?.crew ? (
              <PanelCrew
                crew={detail.crew}
                social={detail.social}
                orbitShips={detail.orbitShips}
                onQueueCrewTraining={onQueueCrewTraining}
                colonyId={colony.id}
                onCrewTransferred={onCrewTransferred}
                onDisassembleShip={onDisassembleShip}
              />
            ) : (
              <div className="bg-swu-surface border border-swu-border rounded px-3 py-2 text-xs text-swu-muted">
                {t('Keine Crewdaten verfügbar. Bitte Backend/Seite neu laden.')}
              </div>
            ))}
        </div>
      </div>
      {selectedField && !selectedBuilding && !contextView && (
        <ColonyFieldDialog
          terrainBaseTypes={fieldCategories.terrainBaseTypes}
          field={selectedField}
          timeState={timeStateForField(selectedField)}
          colonyId={colony.id}
          productionBoost={colony.productionBoost ?? null}
          energyAvailable={currentEnergy}
          storageAmounts={storageAmounts}
          onFetchRepairPreview={
            onFetchRepairPreview
              ? (fieldIndex) => onFetchRepairPreview([fieldIndex])
              : undefined
          }
          onRepairBuilding={onRepairBuilding}
          onSetActivateAfterBuild={onSetActivateAfterBuild}
          building={
            selectedField.buildingId
              ? buildingMap[selectedField.buildingId]
              : undefined
          }
          buildingMap={buildingMap}
          commodityMap={commodityMap}
          terraformingDefs={terraformingDefs}
          wasteAvailability={{
            enabled: detail?.waste?.canDiscard === true,
            reason:
              detail?.featureAccess?.tabs.waste?.reason ??
              t('Lagerfunktion nicht verfügbar'),
          }}
          onClose={() => setSelectedField(null)}
          onOpenContext={(view, functionId) => {
            setHangarInitialView('actions');
            setHangarYard('airfield');
            handleOpenContext(view, functionId);
          }}
          onOpenBuildMenu={() => {
            setBuildFieldFilter(selectedField);
            setSelectedField(null);
            setSelectedBuilding(null);
            setHoveredBuildField(null);
            setMainView('build');
            setContextView(null);
          }}
          onFilterBuildMenuByCommodity={(commodityId) => {
            setBuildCommodityFilterId(commodityId);
            setSelectedField(null);
            setSelectedBuilding(null);
            setHoveredBuildField(null);
            setMainView('build');
            setContextView(null);
          }}
          onOpenAcademy={() => handleMainViewChange('social')}
          onTerraform={onTerraform}
          onBuildDome={onBuildDome}
          onRepairWreck={onRepairWreck}
          onUpgrade={onUpgradeBuilding}
          onDemolish={onDemolish}
          onToggle={onToggle}
        />
      )}
      {!contextView && mainView === 'build' && selectedBuilding && (
        <BuildInspector
          key={colony.id}
          initialPosition={buildPopupPosition}
          suitableFields={fields.filter((field) =>
            highlightedFields.has(field.fieldIndex),
          )}
          selectedBuilding={selectedBuilding}
          hoveredBuildField={inspectorField}
          timeState={timeStateForField(inspectorField)}
          preview={
            buildingPreview?.key === buildingPreviewKey &&
            buildingPreview.status === 'ready'
              ? buildingPreview.preview
              : null
          }
          previewStatus={
            buildingPreview?.key === buildingPreviewKey
              ? buildingPreview.status
              : 'loading'
          }
          buildingMap={buildingMap}
          commodityMap={commodityMap}
          storage={storage}
          energy={currentEnergy}
          deactivateAfterBuild={deactivateAfterBuild}
          onDeactivateAfterBuildChange={setDeactivateAfterBuild}
          onClearSelection={() => {
            setSelectedBuilding(null);
            setHoveredBuildField(null);
          }}
        />
      )}

      {commodityLocations && (
        <CommodityLocationsDialog
          commodityId={commodityLocations.commodityId}
          trigger={commodityLocations.trigger}
          load={loadCommodityLocations}
          onClose={closeCommodityLocations}
        />
      )}
    </div>
  );
}

// ─── Panel: Informationen ────────────────────────────────────
