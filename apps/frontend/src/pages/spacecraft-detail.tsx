import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { CartographyPlanDto } from '@swuniverse/shared';
import type { SpacecraftDetailDto } from '@swuniverse/shared';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import { useSocket } from '../hooks/use-socket';
import { WsEventType, stripShipNameBbCode } from '@swuniverse/shared';
import type { LocalMapResponse } from '../components/spacecraft/LssMap';
import { NavigationPanel } from '../components/spacecraft/NavigationPanel';
import { StationLssPanel } from '../components/spacecraft/StationLssPanel';
import { ShipHeaderTable } from '../components/spacecraft/ShipHeaderTable';
import { ShipControlCenter } from '../components/spacecraft/ShipControlCenter';
import { ReactorPanel } from '../components/spacecraft/ReactorPanel';
import {
  ReactorDistributionContext,
  useReactorControls,
  useReactorDistribution,
} from '../components/spacecraft/useReactorDistribution';
import { TractorBeamPanel } from '../components/spacecraft/TractorBeamPanel';
import { FleetStatusPanel } from '../components/spacecraft/FleetStatusPanel';
import { TrackerPanel } from '../components/spacecraft/TrackerPanel';
import { FleetControlPanel } from '../components/spacecraft/FleetControlPanel';
import { SpacecraftMessageBar } from '../components/spacecraft/SpacecraftMessageBar';
import { ShipStoragePanel } from '../components/spacecraft/ShipStoragePanel';
import { NearbySensorPanel } from '../components/spacecraft/NearbySensorPanel';
import { Dialog, FieldContextPanel } from '../components/spacecraft/FieldContextPanel';
import { ShipModulesPanel } from '../components/spacecraft/ShipModulesPanel';
import { ShipOperationsPanel } from '../components/spacecraft/ShipOperationsPanel';
import { SelfDestructPanel } from '../components/spacecraft/SelfDestructPanel';
import { StationScrappingPanel } from '../components/spacecraft/StationScrappingPanel';
import { AllianceDepotPanel } from '../components/spacecraft/AllianceDepotPanel';
import { SensorOperationsPanel } from '../components/spacecraft/SensorOperationsPanel';
import { FrontMissionPanel } from '../components/spacecraft/FrontMissionPanel';
import { DockingPanel } from '../components/spacecraft/DockingPanel';
import { StationRepairPanel } from '../components/spacecraft/StationRepairPanel';
import { StationTradePostPanel } from '../components/spacecraft/StationTradePostPanel';
import { StationShipyardPanel } from '../components/spacecraft/StationShipyardPanel';
import { StationExpansionPanel } from '../components/spacecraft/StationExpansionPanel';
import { StationConstructionProgressPanel } from '../components/spacecraft/StationConstructionProgressPanel';
import {
  spaceBackgroundTile,
  starTileImage,
  systemTypeImage,
} from '../lib/assets';
import { useFrontAccess } from '../components/starmap/FrontAccess';
import { useToastSetter } from '../components/Toast';
import { PageHeader } from '../components/PageHeader';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { combatReportsLines, type CombatReport } from '../components/spacecraft/CombatReportDialog';

type Spacecraft = SpacecraftDetailDto;

// Keep live slider updates confined to its two consumers, not the ship's maps.
function ReactorDistributionScope({
  ship,
  children,
}: {
  ship: Spacecraft;
  children: ReactNode;
}) {
  const distribution = useReactorDistribution(ship);
  return (
    <ReactorDistributionContext.Provider value={distribution}>
      {children}
    </ReactorDistributionContext.Provider>
  );
}

function HeaderWithEnergy(props: ComponentProps<typeof ShipHeaderTable>) {
  const { flow } = useReactorControls();
  return <ShipHeaderTable {...props} energyFlow={flow} />;
}

function ReactorWithDistribution(
  props: Omit<ComponentProps<typeof ReactorPanel>, 'distribution'>,
) {
  const distribution = useReactorControls();
  return <ReactorPanel {...props} distribution={distribution} />;
}

export function SpacecraftDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <SpacecraftDetail key={id} id={id} />;
}

function SpacecraftDetail({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const [ship, setShip] = useState<Spacecraft | null>(null);
  const [fieldContext, setFieldContext] = useState<
    import('@swuniverse/shared').SpacecraftFieldContextDto | null
  >(null);
  const [cartography, setCartography] = useState<CartographyPlanDto | null>(
    null,
  );
  const [cartographyLoading, setCartographyLoading] = useState(false);
  const [cartographyError, setCartographyError] = useState<string | null>(null);
  const cartographyLocation = useRef('');
  const [loading, setLoading] = useState(true);
  const [selfDestructOpen, setSelfDestructOpen] = useState(false);
  const [scrapOpen, setScrapOpen] = useState(false);
  const [shipInfoOpen, setShipInfoOpen] = useState(false);
  const [energyFlowOpen, setEnergyFlowOpen] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [sensorsOpen, setSensorsOpen] = useState(false);
  const [storageVersion, setStorageVersion] = useState(0);
  const [shipRefreshVersion, setShipRefreshVersion] = useState(0);
  const setActionError = useToastSetter('error');
  const actionResult = useActionResult();
  const frontUnlocked = useFrontAccess();
  const [localMap, setLocalMap] = useState<LocalMapResponse | null>(null);

  const fetchShip = useCallback(async () => {
    const data = await api.get<Spacecraft>(`/spacecraft/${id}`);
    setShip(data);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void fetchShip();
  }, [fetchShip]);

  const refreshShipAndStorage = useCallback(async () => {
    await fetchShip();
    setStorageVersion((version) => version + 1);
    setShipRefreshVersion((version) => version + 1);
  }, [fetchShip]);

  const runTractorAction = async (
    action: () => Promise<{ message: string; combatReports?: CombatReport[] }>,
  ) => {
    try {
      const result = await action();
      actionResult.show([...result.message.split('\n'), ...combatReportsLines(result.combatReports)]);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Aktion fehlgeschlagen',
      );
    }
    await refreshShipAndStorage();
  };

  const locationKey = ship
    ? ship.location.scope === 'SYSTEM'
      ? `system:${ship.location.systemId}:${ship.location.x}:${ship.location.y}`
      : `galaxy:${ship.location.layerId}:${ship.location.x}:${ship.location.y}`
    : '';

  useEffect(() => {
    if (!ship || !locationKey) return;
    let current = true;
    setFieldContext(null);
    void api
      .get<import('@swuniverse/shared').SpacecraftFieldContextDto>(
        `/spacecraft/${ship.id}/field-context`,
      )
      .then((data) => {
        if (current) setFieldContext(data);
      })
      .catch(() => {
        if (current) setFieldContext(null);
      });
    return () => {
      current = false;
    };
  }, [ship?.id, locationKey]);

  useEffect(() => {
    // Systems and map regions share the cartography contract (tmw-K8b3).
    if (!ship) {
      setCartography(null);
      return;
    }
    let current = true;
    // Only a new field shows the loading state; refreshes after actions keep the plan.
    const location = `${ship.id}:${locationKey}`;
    if (cartographyLocation.current !== location) {
      cartographyLocation.current = location;
      setCartography(null);
      setCartographyLoading(true);
    }
    setCartographyError(null);
    void api
      .get<CartographyPlanDto>(`/spacecraft/${ship.id}/cartography`, {
        cache: 'no-store',
      })
      .then((plan) => {
        if (current) setCartography(plan);
      })
      .catch((err: unknown) => {
        if (current) {
          setCartography(null);
          setCartographyError(
            err instanceof Error
              ? err.message
              : 'Kartographiestatus konnte nicht geladen werden',
          );
        }
      })
      .finally(() => {
        if (current) setCartographyLoading(false);
      });
    return () => {
      current = false;
    };
  }, [ship?.id, locationKey, shipRefreshVersion]);

  useSocket(WsEventType.SPACECRAFT_VISIBILITY_CHANGED, (payload) => {
    const event =
      payload as import('@swuniverse/shared').SpacecraftVisibilityPayload;
    if (event.shipId !== Number(id)) return;
    if (event.type === 'REMOVED') {
      setShip(null);
      navigate('/spacecraft');
    } else void fetchShip();
  });

  useSocket(WsEventType.SHIP_MOVED, (payload) => {
    const event = payload as { shipId?: number };
    if (event.shipId !== Number(id)) return;
    void fetchShip();
    setShipRefreshVersion((version) => version + 1);
  });

  useSocket(WsEventType.SPACECRAFT_EVENT, (payload) => {
    const event = payload as { type?: string; shipId?: number };
    if (event.type !== 'SHIELDS_REGENERATED' || event.shipId !== Number(id))
      return;
    void refreshShipAndStorage();
  });

  // Only the owners of the battle's ships get it, e.g. an alert reaction on someone else's flight.
  useSocket(WsEventType.COMBAT_FINISHED, () => void refreshShipAndStorage());

  if (loading)
    return (
      <div className="p-3 text-swu-muted md:p-6">Schiff wird geladen...</div>
    );

  if (!ship)
    return (
      <div className="p-3 md:p-6">
        <p className="text-swu-muted">Schiff nicht gefunden.</p>
        <Link to="/spacecraft" className="text-swu-accent text-sm">
          ← Zurück
        </Link>
      </div>
    );

  const isStation = ship.kind === 'STATION';
  const controlCenter = (
    <ShipControlCenter
      shipId={ship.id}
      canBuildConstruction={fieldContext?.construction?.canBuild === true}
      systems={ship.runtimeSystems}
      onUpdate={refreshShipAndStorage}
      alertState={ship.alertState}
      onActionResult={actionResult.show}
    >
      {isStation && <StationTradePostPanel ship={ship} />}
    </ShipControlCenter>
  );
  const fieldContextPanel = (
    <FieldContextPanel
      shipId={ship.id}
      context={fieldContext}
      onUpdate={refreshShipAndStorage}
      canColonize={ship.isColonizer === true}
      onColonized={(colonyId) =>
        navigate(`/colonies?selected=${colonyId}`)
      }
      onLanded={(colonyId) => navigate(`/colonies?selected=${colonyId}`)}
      runtimeSystems={ship.runtimeSystems}
      canDropBuoy={ship.actions?.dropBuoy?.available ?? true}
      isShuttle={ship.isShuttle === true}
      onActionResult={actionResult.show}
      cartography={cartography}
      cartographyLoading={cartographyLoading}
      cartographyError={cartographyError}
      onCartographyChange={setCartography}
    />
  );
  const operationsPanel = (
    <ShipOperationsPanel
      shipId={ship.id}
      showDetails={shipInfoOpen}
      onCloseDetails={() => setShipInfoOpen(false)}
      showEnergy={energyFlowOpen}
      onCloseEnergy={() => setEnergyFlowOpen(false)}
    />
  );
  const reactorPanel = (
    <div id="ship-reactor">
      <ReactorWithDistribution
        shipId={ship.id}
        battery={ship.battery}
        batteryMax={ship.batteryMax}
        reloadBattery={isStation ? (ship.reloadBattery ?? false) : undefined}
        reactorFuel={ship.reactorFuel ?? 0}
        reactorFuelMax={ship.reactorFuelMax ?? 0}
        reactorOutput={ship.reactorOutput}
        hyperdriveActive={ship.runtimeSystems?.WARPDRIVE?.active === true}
        inSystem={ship.location.scope === 'SYSTEM'}
        hasReactor={ship.runtimeSystems?.REACTOR != null}
        hasWarpdrive={ship.runtimeSystems?.WARPDRIVE != null}
        fleetMembers={
          ship.fleetId != null && ship.fleetLeaderId === ship.id
            ? ship.fleetMembers
            : undefined
        }
        onUpdate={refreshShipAndStorage}
        onActionResult={actionResult.show}
        hyperdriveBooster={ship.runtimeSystems?.HYPERDRIVE_BOOSTER}
        navicomputer={
          ship.location.scope !== 'SYSTEM' &&
          (ship.runtimeSystems?.HYPERSPACE_COIL?.integrity ?? 0) > 0
            ? {
                cooldown: ship.runtimeSystems?.HYPERSPACE_COIL?.cooldown,
                // shortcut: the navigation panel's in-flight flags are not visible here; status covers flights.
                disabled:
                  ship.status !== 'IDLE' ||
                  ship.energy < (ship.dockedAtId != null ? 56 : 55) ||
                  !ship.runtimeSystems?.WARPDRIVE?.active,
                onJump: async (result) => {
                  const lines = combatReportsLines(result.combatReports);
                  if (lines.length) actionResult.show(lines);
                  await refreshShipAndStorage();
                },
              }
            : undefined
        }
      />
    </div>
  );
  const tractorPanel = (
    <div className="mt-2">
      <TractorBeamPanel
        holding={ship.tractor?.holding ?? null}
        heldBy={ship.tractor?.heldBy ?? null}
        isStation={ship.kind === 'STATION'}
        deflectorHealthy={
          (ship.runtimeSystems?.SHIELDS?.integrity ?? 0) > 0
        }
        onDock={() =>
          void runTractorAction(() =>
            api.post<{ message: string }>(
              `/spacecraft/${ship.id}/tractor/dock`,
              {},
            ),
          )
        }
        onDeactivate={() =>
          void runTractorAction(async () => {
            await api.delete(`/spacecraft/${ship.id}/tractor`);
            return { message: 'Traktorstrahl deaktiviert' };
          })
        }
        onEscape={() =>
          void runTractorAction(() =>
            api.post<{ message: string; combatReports?: CombatReport[] }>(
              `/spacecraft/${ship.id}/tractor/escape`,
              {},
            ),
          )
        }
      />
    </div>
  );
  const trackerPanel = (
    <div className="mt-2">
      <TrackerPanel
        shipId={ship.id}
        system={ship.runtimeSystems?.TRACKER}
        onUpdate={refreshShipAndStorage}
        onActionResult={actionResult.show}
      />
    </div>
  );

  const content = (
    <div className="p-2 pb-[calc(56px+env(safe-area-inset-bottom,0px)+8px)] md:p-4 md:pb-4">
      <div className="mb-2">
        <PageHeader
          segments={[
            { label: 'Schiffe', to: '/spacecraft' },
            { label: stripShipNameBbCode(ship.name) },
          ]}
        />
      </div>
      {/* Sticky below the fixed header (58/86px) so results stay visible further down (PO 2026-12-04). */}
      <div className="sticky top-[58px] z-20 max-h-[50vh] overflow-y-auto md:top-[86px] mb-2 bg-swu-bg empty:hidden">
        <ActionResult messages={actionResult.messages} combatReport={actionResult.combatReport} onClose={actionResult.clear} />
      </div>

      <SpacecraftMessageBar shipId={ship.id} />
      <HeaderWithEnergy
        ship={{
          ...ship,
          region: fieldContext?.region ?? ship.region,
          adminRegion: fieldContext?.adminRegion ?? ship.adminRegion,
        }}
        onUpdate={refreshShipAndStorage}
        onSelfDestruct={() => setSelfDestructOpen(true)}
        onScrap={
          // STU `canBeScrapped`; a construction always shows scrap instead of self-destruct.
          isStation &&
          (ship.stationRole === 'CONSTRUCTION' || ship.status !== 'UNDER_SCRAPPING')
            ? () => setScrapOpen(true)
            : undefined
        }
        onInfo={() => setShipInfoOpen(true)}
        onEnergy={() => setEnergyFlowOpen(true)}
        standby={ship.operatingMode === 'STANDBY'}
        onActionResult={actionResult.show}
        alertState={ship.alertState}
        onNavigation={() => setNavigationOpen(true)}
        onSensors={() => setSensorsOpen(true)}
        systems={ship.runtimeSystems}
      >
        <ShipModulesPanel shipId={ship.id} compact />
      </HeaderWithEnergy>

      {isStation ? (
        // STU station view (spacecraft.twig 201–271): control 1/3, LSS and yards 2/3.
        <div className="mt-2 grid gap-2 xl:grid-cols-[1fr_2fr] xl:items-start">
          <div className="flex min-w-0 flex-col gap-2 [&>*]:mt-0">
            <DockingPanel ship={ship} onChanged={refreshShipAndStorage} />
            {controlCenter}
            {fieldContextPanel}
            {operationsPanel}
            {reactorPanel}
            {tractorPanel}
            {trackerPanel}
            {ship.status === 'UNDER_CONSTRUCTION' && (
              <StationConstructionProgressPanel stationId={ship.id} refreshKey={ship} />
            )}
            {/* STU control_right "Demontagefortschritt": the scrap icon is hidden while it runs. */}
            {ship.status === 'UNDER_SCRAPPING' && (
              <StationScrappingPanel
                stationId={ship.id}
                refreshKey={shipRefreshVersion}
                onChanged={refreshShipAndStorage}
                onRemoved={() => navigate('/spacecraft')}
              />
            )}
            {ship.stationRole === 'CONSTRUCTION' && (
              <StationExpansionPanel stationId={ship.id} onExpanded={refreshShipAndStorage} />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2 [&>*]:mt-0">
            <StationLssPanel
              stationId={ship.id}
              isSensorArray={ship.stationRole === 'SENSOR'}
              lssActive={ship.runtimeSystems?.LONG_RANGE_SENSORS?.active}
              onUpdate={refreshShipAndStorage}
            />
            <StationRepairPanel ship={ship} onChanged={refreshShipAndStorage} />
            {ship.stationRole === 'SHIPYARD' && (
              <StationShipyardPanel stationId={ship.id} onChanged={refreshShipAndStorage} />
            )}
          </div>
        </div>
      ) : (
        <div className="mt-2 grid gap-2 xl:grid-cols-[minmax(min-content,1.2fr)_minmax(240px,0.9fr)_minmax(220px,0.75fr)] xl:items-start">
          <div id="ship-navigation">
            <NavigationPanel
              ship={ship}
              onShipUpdate={refreshShipAndStorage}
              refreshVersion={shipRefreshVersion}
              onLocalMapChange={setLocalMap}
              cartography={cartography}
              onActionResult={actionResult.show}
            />
          </div>
          <div className="space-y-2">
            {frontUnlocked && (
              <FrontMissionPanel
                shipId={ship.id}
                location={ship.location}
                sightings={
                  (localMap?.mode === 'system' && localMap.missionTargets) || []
                }
                refreshKey={shipRefreshVersion}
              />
            )}
            {controlCenter}
            <FleetControlPanel
              shipId={ship.id}
              fleetId={ship.fleetId ?? null}
              fleetLeaderId={ship.fleetLeaderId ?? null}
              hasWarpdrive={ship.runtimeSystems?.WARPDRIVE != null}
              inSystem={ship.location.scope === 'SYSTEM'}
              onUpdate={refreshShipAndStorage}
              onActionResult={actionResult.show}
            />
            <DockingPanel ship={ship} onChanged={refreshShipAndStorage} />
            {fieldContextPanel}
          </div>
          <div>
            {operationsPanel}
            {reactorPanel}
            {tractorPanel}
            {trackerPanel}
            <div className="mt-2">
              <FleetStatusPanel
                shipId={ship.id}
                fleetId={ship.fleetId ?? null}
                fleetLeaderId={ship.fleetLeaderId ?? null}
                fleetIsFixed={ship.fleetIsFixed ?? false}
                refreshKey={shipRefreshVersion}
                onUpdate={refreshShipAndStorage}
              />
            </div>
          </div>
        </div>
      )}

      {navigationOpen && (
        <StarMapDialog
          shipId={ship.id}
          onClose={() => setNavigationOpen(false)}
        />
      )}
      <SensorOperationsPanel
        shipId={ship.id}
        open={sensorsOpen}
        onClose={() => setSensorsOpen(false)}
        onUpdate={refreshShipAndStorage}
      />

      <SelfDestructPanel
        shipId={ship.id}
        destroyed={ship.status === 'DESTROYED'}
        open={selfDestructOpen}
        onClose={() => setSelfDestructOpen(false)}
        onDestroyed={() => navigate('/spacecraft')}
      />

      {scrapOpen && (
        <Dialog
          title={ship.stationRole === 'CONSTRUCTION' ? 'Konstrukt entfernen' : 'Station demontieren'}
          label="Station demontieren"
          onClose={() => setScrapOpen(false)}
        >
          <StationScrappingPanel
            stationId={ship.id}
            refreshKey={shipRefreshVersion}
            onChanged={refreshShipAndStorage}
            onRemoved={() => navigate('/spacecraft')}
          />
        </Dialog>
      )}

      <NearbySensorPanel
        shipId={ship.id}
        locationKey={locationKey}
        refreshKey={shipRefreshVersion}
        systems={ship.runtimeSystems}
        onUpdate={refreshShipAndStorage}
        onActionResult={actionResult.show}
      />
      {isStation &&
        ['DEPOT_SMALL', 'DEPOT_LARGE'].includes(ship.stationRole ?? '') && (
          <AllianceDepotPanel
            stationId={ship.id}
            refreshKey={shipRefreshVersion}
            onChanged={refreshShipAndStorage}
          />
        )}
      <div className="mt-2">
        <div id="ship-storage">
          <ShipStoragePanel
            key={ship.id}
            shipId={ship.id}
            cargoMax={ship.cargoMax ?? 0}
            refreshKey={storageVersion}
            hyperdriveActive={ship.runtimeSystems?.WARPDRIVE?.active === true}
            onChanged={refreshShipAndStorage}
          />
        </div>
      </div>
    </div>
  );
  return (
    <ReactorDistributionScope ship={ship}>{content}</ReactorDistributionScope>
  );
}

interface StarMapField {
  id: number;
  x: number;
  y: number;
  name: string;
  passable: boolean;
  fieldTypeKey: string;
  fieldTypeId: number;
  systemTypeId?: number | null;
  tooltip: string;
}

interface StarMapData {
  center: { x: number; y: number };
  fields: StarMapField[];
}

function StarMapDialog({
  shipId,
  onClose,
}: {
  shipId: number;
  onClose: () => void;
}) {
  const [map, setMap] = useState<StarMapData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<StarMapData>(
        `/spacecraft/${shipId}/centred-map?sectionX=0&sectionY=0`,
      )
      .then(setMap)
      .catch((err: unknown) =>
        setError(
          err instanceof Error
            ? err.message
            : 'Sternkarte konnte nicht geladen werden',
        ),
      );
  }, [shipId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sternkarte"
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="max-h-[90vh] w-full max-w-4xl overflow-auto border border-swu-border bg-swu-bg p-3 shadow-xl">
        <header className="mb-3 flex items-center justify-between border-b border-swu-border pb-2">
          <h2 className="text-sm font-bold text-swu-primary">Sternkarte</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-swu-muted"
          >
            Schließen
          </button>
        </header>
        {error ? (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        ) : !map ? (
          <p className="text-xs text-swu-muted">Sternkarte wird geladen…</p>
        ) : (
          <div
            className="grid gap-px bg-swu-border"
            style={{ gridTemplateColumns: 'repeat(20, minmax(0, 1fr))' }}
          >
            {Array.from({ length: 400 }, (_, index) => {
              const x = map.center.x - 10 + (index % 20);
              const y = map.center.y - 10 + Math.floor(index / 20);
              const field = map.fields.find(
                (entry) => entry.x === x && entry.y === y,
              );
              const isShip = x === map.center.x && y === map.center.y;
              return (
                <div
                  key={`${x}-${y}`}
                  title={field?.tooltip ?? `[${x},${y}] unbekannt`}
                  className={`relative aspect-square min-w-0 overflow-hidden border border-black/20 ${isShip ? 'z-10 ring-2 ring-emerald-400' : field?.passable ? '' : 'opacity-60'}`}
                  style={{
                    backgroundImage: `url(${field?.fieldTypeKey === 'EMPTY_SPACE' ? spaceBackgroundTile(x, y) : field ? starTileImage(field.fieldTypeId) : spaceBackgroundTile(x, y)})`,
                    backgroundSize: 'cover',
                  }}
                >
                  {field?.systemTypeId && (
                    <img
                      src={systemTypeImage(field.systemTypeId)}
                      alt=""
                      className="absolute inset-0 size-full object-contain"
                    />
                  )}
                  {isShip && (
                    <span className="absolute inset-0 grid place-items-center text-sm text-emerald-300">
                      ◆
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
