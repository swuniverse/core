import { PlayerName } from '../PlayerName';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  SpacecraftBoardingResultDto,
  SpacecraftTractorResultDto,
  SpacecraftDockResultDto,
  SpacecraftNearbyDto,
  SpacecraftNearbyFleetDto,
  SpacecraftNearbyTargetDto,
  SpacecraftSalvagePodsResultDto,
  SpacecraftTargetScanDto,
  SpacecraftTakeoverDto,
  ShipHangarDto,
} from '@swuniverse/shared';
import { WRECK_IMAGE, commodityImage, shipImage } from '../../lib/assets';
import { api } from '../../services/api';
import { useSocket } from '../../hooks/use-socket';
import { WsEventType, stripShipNameBbCode } from '@swuniverse/shared';
import { TransferDialog } from './TransferDialog';
import { EpsTransferDialog } from './EpsTransferDialog';
import { TargetScanDialog } from './TargetScanDialog';
import { QuickPmDialog } from '../messaging/QuickPmDialog';
import { combatReportLines } from './CombatReportDialog';
import { dockResultText } from './DockResult';
import { ShipName } from '../ShipName';
import { HoverIcon } from '../HoverIcon';
import { useToastSetter } from '../Toast';

export function NearbySensorPanel({
  shipId,
  locationKey,
  refreshKey,
  systems,
  onUpdate,
  onActionResult,
}: {
  shipId: number;
  locationKey: string;
  refreshKey?: number;
  systems?: Record<string, { active: boolean }>;
  onUpdate: () => void;
  /** Multi-line results (combat, boarding, tractor, salvage) go to the page's Meldungsbox. */
  onActionResult: (lines: string[]) => void;
}) {
  const [nearby, setNearby] = useState<SpacecraftNearbyDto | null>(null);
  const setError = useToastSetter('error');
  const [scanResult, setScanResult] = useState<SpacecraftTargetScanDto | null>(
    null,
  );
  const [wreck, setWreck] = useState<{
    id: number;
    hull: number;
    cargo: Array<{ commodityId: number; amount: number; name?: string | null }>;
    modules: Array<{ commodityId: number; amount: number; name?: string | null }>;
  } | null>(null);
  const [messageTarget, setMessageTarget] =
    useState<SpacecraftNearbyTargetDto | null>(null);
  const [transfer, setTransfer] = useState<{
    target: SpacecraftNearbyTargetDto;
    direction: 'TO_TARGET' | 'FROM_TARGET';
  } | null>(null);
  const [epsTarget, setEpsTarget] = useState<SpacecraftNearbyTargetDto | null>(
    null,
  );
  const showDockResult = useToastSetter('info');
  const [collapsedFleets, setCollapsedFleets] = useState<Set<number>>(
    () => new Set(),
  );
  const nbsActive = systems?.SHORT_RANGE_SENSORS?.active === true;
  const trackerAvailable = systems?.TRACKER?.active === false;

  const hasShuttleRamp = systems?.SHUTTLE_RAMP != null;
  // Ships the hangar could take in right now (own ships at the same field that fit).
  const [collectableShuttleIds, setCollectableShuttleIds] = useState<Set<number>>(new Set());

  const refreshNearby = useCallback(async () => {
    if (!nbsActive) return;
    try {
      setNearby(
        await api.get<SpacecraftNearbyDto>(`/spacecraft/${shipId}/nearby`),
      );
      const hangar = hasShuttleRamp
        ? await api
            .get<ShipHangarDto>(`/spacecraft/${shipId}/hangar`)
            .catch(() => null)
        : null;
      setCollectableShuttleIds(
        new Set(
          (hangar?.nearby ?? [])
            .filter((candidate) => candidate.blockReason == null)
            .map((candidate) => candidate.id),
        ),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nahbereichsdaten fehlen');
    }
  }, [nbsActive, shipId, hasShuttleRamp, setError]);

  const salvagePod = async (podId: number) => {
    setError(null);
    try {
      const result = await api.post<SpacecraftSalvagePodsResultDto>(
        `/spacecraft/${shipId}/nearby/escape-pods/${podId}/salvage`,
        {},
      );
      onActionResult(result.message.split('\n'));
      onUpdate();
      await refreshNearby();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bergung fehlgeschlagen');
    }
  };

  useEffect(() => {
    setNearby(null);
    setError(null);
    void refreshNearby();
  }, [locationKey, refreshKey, refreshNearby, setError]);

  useEffect(() => {
    const expiresAt = nearby?.tachyonScanExpiresAt;
    if (expiresAt == null) return;
    const timer = setTimeout(
      () => void refreshNearby(),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [nearby?.tachyonScanExpiresAt, refreshNearby]);

  useSocket(
    WsEventType.SPACECRAFT_VISIBILITY_CHANGED,
    () => void refreshNearby(),
  );

  useSocket(WsEventType.SPACECRAFT_EVENT, (payload) => {
    const event = payload as { shipId?: number; type?: string };
    if (event.type?.startsWith('HYPERSPACE_')) void refreshNearby();
  });

  async function toggleNbs() {
    await api.patch(`/spacecraft/${shipId}/systems/SHORT_RANGE_SENSORS`, {
      active: !nbsActive,
    });
    onUpdate();
  }

  async function collectShuttle(targetId: number) {
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/hangar/store`, { targetId });
      onUpdate();
      await refreshNearby();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Schiff konnte nicht aufgenommen werden');
    }
  }

  async function dock(path: string) {
    setError(null);
    try {
      showDockResult(
        dockResultText(
          await api.post<SpacecraftDockResultDto>(
            `/spacecraft/${shipId}/${path}`,
            {},
          ),
        ),
      );
      await refreshNearby();
      await onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Andocken fehlgeschlagen');
    }
  }

  async function attack(target: SpacecraftNearbyTargetDto) {
    try {
      onActionResult(
        combatReportLines(
          await api.post('/combat/attack', {
            attackerId: shipId,
            targetId: target.id,
          }),
        ),
      );
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Angriff fehlgeschlagen');
    }
  }

  async function track(target: SpacecraftNearbyTargetDto) {
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/tracker/${target.id}`, {});
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Markierung fehlgeschlagen',
      );
    }
  }

  async function board(target: SpacecraftNearbyTargetDto) {
    setError(null);
    try {
      const result = await api.post<SpacecraftBoardingResultDto>(
        `/spacecraft/${shipId}/nearby/${target.id}/board`,
        {},
      );
      onActionResult([
        ...result.message.split('\n'),
        ...(result.threatReport ? combatReportLines(result.threatReport) : []),
      ]);
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Enterversuch fehlgeschlagen',
      );
    }
  }

  async function startTakeover(target: SpacecraftNearbyTargetDto) {
    setError(null);
    try {
      await api.post<SpacecraftTakeoverDto>(
        `/spacecraft/${shipId}/nearby/${target.id}/takeover`,
        {},
      );
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Übernahme fehlgeschlagen');
    }
  }

  async function cancelTakeover() {
    setError(null);
    try {
      await api.delete(`/spacecraft/${shipId}/takeover`);
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Abbruch fehlgeschlagen');
    }
  }

  async function intercept(target: SpacecraftNearbyTargetDto) {
    try {
      await api.post(`/spacecraft/${shipId}/nearby/${target.id}/intercept`, {});
      await refreshNearby();
      await onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Hyperraumabfang fehlgeschlagen',
      );
    }
  }

  function toggleFleet(fleetId: number) {
    setCollapsedFleets((current) => {
      const next = new Set(current);
      if (!next.delete(fleetId)) next.add(fleetId);
      return next;
    });
  }

  async function joinFleet(fleetId: number) {
    try {
      await api.post(`/spacecraft/fleets/${fleetId}/join`, { shipId });
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Flottenbeitritt fehlgeschlagen',
      );
    }
  }

  async function activateTractor(target: SpacecraftNearbyTargetDto) {
    setError(null);
    try {
      const result = await api.post<SpacecraftTractorResultDto>(
        `/spacecraft/${shipId}/nearby/${target.id}/tractor`,
        {},
      );
      onActionResult([
        ...result.message.split('\n'),
        ...(result.threatReport ? combatReportLines(result.threatReport) : []),
      ]);
      await refreshNearby();
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Traktorstrahl fehlgeschlagen',
      );
    }
  }

  async function scan(target: SpacecraftNearbyTargetDto) {
    try {
      const result = await api.post<SpacecraftTargetScanDto>(
        `/spacecraft/${shipId}/nearby/${target.id}/scan`,
        {},
      );
      setScanResult(result);
      onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Scan fehlgeschlagen');
    }
  }

  const ships = nearby?.ships ?? [];
  const fleetIds = new Set(nearby?.fleets?.map((fleet) => fleet.id));
  const stations = ships.filter((target) => target.kind === 'STATION');
  // STU FleetNfsItem: the leader heads the fleet rows.
  const shipsOf = ({ id, leadShipId }: SpacecraftNearbyFleetDto) =>
    ships
      .filter((target) => target.kind !== 'STATION' && target.fleetId === id)
      .sort(
        (a, b) => Number(b.id === leadShipId) - Number(a.id === leadShipId),
      );
  const singleShips = ships.filter(
    (target) =>
      target.kind !== 'STATION' &&
      (target.fleetId == null || !fleetIds.has(target.fleetId)),
  );
  const groupRow = (label: string) => (
    <tr>
      <td className="border border-swu-border p-1" />
      <td colSpan={5} className="border border-swu-border p-1 text-swu-muted">
        {label}
      </td>
    </tr>
  );
  const renderTarget = (target: SpacecraftNearbyTargetDto) => (
    <tr key={target.id}>
      <td className="border border-swu-border p-1">
        {/* STU nbslist_body: phaser in its own leading slot, then scan … dock. */}
        <div className="flex items-start gap-1">
          <span className="w-5 shrink-0">
            {(target.actions.attack || target.actions.attackReason) && (
              <button
                type="button"
                onClick={() => void attack(target)}
                title={
                  target.actions.attackReason ??
                  (target.cloaked
                    ? 'Getarntes Ziel angreifen'
                    : `${stripShipNameBbCode(target.name)} angreifen`)
                }
                aria-label={target.cloaked ? 'Getarntes Ziel angreifen' : 'Angreifen'}
                className="group disabled:opacity-40"
                disabled={!target.actions.attack}
              >
                <HoverIcon
                  src="/assets/buttons/phaser1.png"
                  hoverSrc="/assets/buttons/phaser2.png"
                />
              </button>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-1">
            {target.actions.scan && (
              <button
                type="button"
                onClick={() => void scan(target)}
                title={`${stripShipNameBbCode(target.name)} scannen`}
                aria-label="Scannen"
                className="group"
              >
                <HoverIcon src="/assets/buttons/lupe1.png" hoverSrc="/assets/buttons/lupe2.png" />
              </button>
            )}
            {target.actions.intercept && (
              <button
                type="button"
                onClick={() => void intercept(target)}
                title={`${stripShipNameBbCode(target.name)} aus dem Hyperraum zwingen`}
                aria-label="Hyperraumabfang"
                className="group"
              >
                <HoverIcon src="/assets/buttons/inc1.png" hoverSrc="/assets/buttons/inc2.png" />
              </button>
            )}
            {target.inHyperspace && (
              <span className="text-swu-muted">Im Hyperraum</span>
            )}
            {target.actions.energyTransfer && (
              <button
                type="button"
                onClick={() => setEpsTarget(target)}
                title={`Energie zur ${stripShipNameBbCode(target.name)} transferieren`}
                aria-label={`Energie zur ${stripShipNameBbCode(target.name)} transferieren`}
                className="group"
              >
                <HoverIcon src="/assets/buttons/e_trans1.png" hoverSrc="/assets/buttons/e_trans2.png" />
              </button>
            )}
            {target.actions.transfer && (
              <>
                <button
                  type="button"
                  onClick={() => setTransfer({ target, direction: 'TO_TARGET' })}
                  title={`Fracht an ${stripShipNameBbCode(target.name)} übergeben`}
                  aria-label={`Fracht an ${stripShipNameBbCode(target.name)} übergeben`}
                  className="group"
                >
                  <HoverIcon src="/assets/buttons/b_down1.png" hoverSrc="/assets/buttons/b_down2.png" />
                </button>
                <button
                  type="button"
                  onClick={() => setTransfer({ target, direction: 'FROM_TARGET' })}
                  title={`Fracht von ${stripShipNameBbCode(target.name)} übernehmen`}
                  aria-label={`Fracht von ${stripShipNameBbCode(target.name)} übernehmen`}
                  className="group"
                >
                  <HoverIcon src="/assets/buttons/b_up1.png" hoverSrc="/assets/buttons/b_up2.png" />
                </button>
              </>
            )}
            {target.actions.tractor && (
              <button
                type="button"
                onClick={() => void activateTractor(target)}
                title={`${stripShipNameBbCode(target.name)} mit Traktorstrahl erfassen`}
                aria-label="Traktorstrahl"
                className="group"
              >
                <HoverIcon src="/assets/buttons/trak1.png" hoverSrc="/assets/buttons/trak2.png" />
              </button>
            )}
            {target.actions.boarding && (
              <button
                type="button"
                onClick={() => void board(target)}
                title={`${stripShipNameBbCode(target.name)} entern`}
                aria-label="Entern"
                className="group"
              >
                <HoverIcon src="/assets/buttons/boa1.png" hoverSrc="/assets/buttons/boa2.png" />
              </button>
            )}
            {target.takeover && target.takeover.attackerId === shipId && (
              <span
                className="inline-flex items-center gap-1"
                aria-label={`Übernahmefortschritt ${target.takeover.totalTicks - target.takeover.ticksRemaining} von ${target.takeover.totalTicks}`}
              >
                {target.takeover.totalTicks - target.takeover.ticksRemaining}/
                {target.takeover.totalTicks}
                <button
                  type="button"
                  onClick={() => void cancelTakeover()}
                  title="Übernahme abbrechen"
                  className="group"
                >
                  <HoverIcon src="/assets/buttons/untake2.png" hoverSrc="/assets/buttons/untake1.png" />
                </button>
              </span>
            )}
            {target.actions.takeover && !target.takeover && (
              <button
                type="button"
                onClick={() => void startTakeover(target)}
                title={`${stripShipNameBbCode(target.name)} übernehmen`}
                aria-label="Übernehmen"
                className="group"
              >
                <HoverIcon src="/assets/buttons/take1.png" hoverSrc="/assets/buttons/take2.png" />
              </button>
            )}
            {collectableShuttleIds.has(target.id) && (
              <button
                type="button"
                onClick={() => void collectShuttle(target.id)}
                title={`${stripShipNameBbCode(target.name)} im Hangar aufnehmen`}
                aria-label="Schiff aufnehmen"
                className="group"
              >
                <HoverIcon src="/assets/buttons/landshuttle1.png" hoverSrc="/assets/buttons/landshuttle2.png" />
              </button>
            )}
            {trackerAvailable &&
              !target.isOwn &&
              !target.inHyperspace &&
              !target.cloaked && (
                <button
                  type="button"
                  onClick={() => void track(target)}
                  title={`${stripShipNameBbCode(target.name)} mit Peilsender markieren`}
                  aria-label="Peilsender"
                  className="group"
                >
                  <HoverIcon src="/assets/buttons/mark.png" hoverSrc="/assets/buttons/mark_1.png" />
                </button>
              )}
            {target.actions.dock && (
              <button
                type="button"
                onClick={() => void dock(`dock/${target.id}`)}
                title={`An ${stripShipNameBbCode(target.name)} andocken`}
                aria-label={`An ${stripShipNameBbCode(target.name)} andocken`}
                className="group"
              >
                <HoverIcon src="/assets/buttons/dock1.png" hoverSrc="/assets/buttons/dock2.png" />
              </button>
            )}
            {nearby?.actionsAvailable === false && !target.inHyperspace && (
              <span className="text-swu-muted">Hyperantrieb aktiv</span>
            )}
          </span>
        </div>
      </td>
      <td className="border border-swu-border bg-black p-1">
        {target.isOwn ? (
          <Link to={`/spacecraft/${target.id}`}>
            <img
              src={shipImage(target.shipClassId, target.shipClassKey)}
              alt=""
              className="max-h-16 max-w-full object-contain"
            />
          </Link>
        ) : (
          <img
            src={shipImage(target.shipClassId, target.shipClassKey)}
            alt=""
            className="max-h-16 max-w-full object-contain"
          />
        )}
      </td>
      <td className="border border-swu-border p-1">
        {target.hasLogBook && (
          <img
            src="/assets/buttons/log.png"
            alt="Logbuch verfügbar"
            title="Logbuch verfügbar"
            className="inline size-5"
          />
        )}
      </td>
      <td className="border border-swu-border p-1 text-swu-primary">
        {target.isOwn ? (
          <Link
            to={`/spacecraft/${target.id}`}
            className="hover:text-swu-accent"
          >
            <ShipName name={target.name} />
          </Link>
        ) : (
          <ShipName name={target.name} />
        )}
        {target.rpgActive && (
          <img
            src="/assets/buttons/rpg1.png"
            alt="RPG-Modul aktiv"
            title="RPG-Modul aktiv"
            className="ml-1 inline size-5"
          />
        )}
        {target.cloaked && (
          <span className="ml-1 text-swu-muted">Getarnt (aufgedeckt)</span>
        )}
      </td>
      <td className="border border-swu-border p-1 font-mono break-words">
        <span className="block">{target.hull}/{target.hullMax}</span>
        {target.tractored && (
          <span className="block text-swu-accent">Traktor</span>
        )}
        {target.shieldsActive && (
          <span className="block text-cyan-300">Schilde ({target.shields})</span>
        )}
      </td>
      <td className="border border-swu-border p-1">
        {target.actions.contact && (
          <button
            type="button"
            onClick={() => setMessageTarget(target)}
            title={`Nachricht an ${target.username ?? target.name} verfassen`}
            aria-label="Nachricht"
            className="group mr-1"
          >
            <HoverIcon src="/assets/buttons/msg1.png" hoverSrc="/assets/buttons/msg2.png" />
          </button>
        )}
        <PlayerName name={target.username ?? 'Niemand'} />
      </td>
    </tr>
  );

  // STU spacecraft.twig shows the NBS block only with near field sensors (`hasNbs`).
  if (systems && !systems.SHORT_RANGE_SENSORS) return null;
  return (
    <section
      className="mt-2 border border-swu-border bg-swu-surface text-xs"
      aria-labelledby="nearby-sensor-heading"
      data-tutorial="ship-nearby"
    >
      <h3
        id="nearby-sensor-heading"
        className="border-b border-swu-border text-center font-bold text-swu-primary"
      >
        <button
          type="button"
          onClick={() => void toggleNbs()}
          className="px-3 py-1 hover:text-swu-accent"
        >
          <img
            src={`/assets/buttons/${nbsActive ? 'kss1.png' : 'kss2.png'}`}
            alt=""
            className="mr-1 inline size-5"
          />
          Nahbereichssensoren {nbsActive ? 'deaktivieren' : 'aktivieren'}
        </button>
      </h3>
      {!nbsActive ? (
        <p className="p-2 text-swu-muted">
          Nahbereichssensoren sind nicht aktiv.
        </p>
      ) : (
        <>
          {nearby?.cloakedShipsHint && (
            <p role="status" className="p-2 text-amber-400">
              Es befinden sich getarnte Schiffe in diesem Sektor
            </p>
          )}
          <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] table-fixed border-collapse break-words">
            <colgroup>
              {/* STU nbslist: 30px+120px actions, 200px image, log, name, 160px hull, settler */}
              <col className="w-[150px]" />
              <col className="w-[200px]" />
              <col className="w-8" />
              <col />
              <col className="w-[160px]" />
              <col />
            </colgroup>
            <thead className="text-left text-swu-muted">
              <tr>
                <th className="border border-swu-border p-1">Aktionen</th>
                <th className="border border-swu-border p-1" />
                <th className="border border-swu-border p-1" />
                <th className="border border-swu-border p-1">Name</th>
                <th className="border border-swu-border p-1">Zustand</th>
                <th className="border border-swu-border p-1">Siedler</th>
              </tr>
            </thead>
            <tbody>
              {stations.length > 0 && groupRow('Stationen')}
              {stations.map(renderTarget)}
              {nearby?.fleets?.map((fleet) => {
                const members = shipsOf(fleet);
                const lead = members.find(
                  (target) => target.id === fleet.leadShipId,
                );
                const collapsed = collapsedFleets.has(fleet.id);
                return (
                  <Fragment key={`fleet-${fleet.id}`}>
                    <tr data-testid={`nbs-fleet-${fleet.id}`}>
                      <td className="border border-swu-border p-1 text-swu-muted">
                        {fleet.visibleShips} Schiffe
                        {fleet.canJoin && (
                          <button
                            type="button"
                            onClick={() => void joinFleet(fleet.id)}
                            title="Flotte beitreten"
                            className="ml-1"
                          >
                            <img
                              src="/assets/buttons/fleet.png"
                              alt="Flotte beitreten"
                              className="inline size-5"
                            />
                          </button>
                        )}
                      </td>
                      <td colSpan={4} className="border border-swu-border p-1">
                        {fleet.defending && (
                          <img
                            src="/assets/buttons/defend1.png"
                            alt="verteidigt die Kolonie"
                            title="verteidigt die Kolonie"
                            className="mr-1 inline size-5"
                          />
                        )}
                        {fleet.blocking && (
                          <img
                            src="/assets/buttons/block1.png"
                            alt="blockiert die Kolonie"
                            title="blockiert die Kolonie"
                            className="mr-1 inline size-5"
                          />
                        )}
                        {fleet.isOwn ? (
                          <Link
                            to={`/spacecraft/${fleet.leadShipId}`}
                            className="text-swu-primary hover:text-swu-accent"
                          >
                            <ShipName name={fleet.name} />
                          </Link>
                        ) : (
                          <span className="text-swu-primary"><ShipName name={fleet.name} /></span>
                        )}{' '}
                        (
                        <button
                          type="button"
                          onClick={() => toggleFleet(fleet.id)}
                          className="text-swu-muted hover:text-swu-accent"
                        >
                          {collapsed ? 'aufklappen' : 'zuklappen'}
                        </button>
                        )
                        {fleet.canDockFleet && (
                          <>
                            {' '}
                            (
                            <button
                              type="button"
                              onClick={() =>
                                void dock(`dock-fleet/${fleet.id}`)
                              }
                              title={`Flotte ${stripShipNameBbCode(fleet.name)} andocken`}
                              className="text-swu-muted hover:text-swu-accent"
                            >
                              andocken
                            </button>
                            )
                          </>
                        )}
                      </td>
                      <td className="border border-swu-border p-1">
                        {collapsed && (
                          <>
                            {lead && !fleet.isOwn && lead.actions.contact && (
                              <button
                                type="button"
                                onClick={() => setMessageTarget(lead)}
                                title={`Nachricht an ${fleet.username ?? stripShipNameBbCode(fleet.name)} verfassen`}
                                className="mr-1"
                              >
                                <img
                                  src="/assets/buttons/msg1.png"
                                  alt="Nachricht"
                                  className="inline size-5"
                                />
                              </button>
                            )}
                            <PlayerName name={fleet.username ?? 'Niemand'} />
                          </>
                        )}
                      </td>
                    </tr>
                    {!collapsed && members.map(renderTarget)}
                  </Fragment>
                );
              })}
              {singleShips.length > 0 && groupRow('Einzelschiffe')}
              {singleShips.map(renderTarget)}
              {(nearby?.ships.length ?? 0) === 0 &&
                !nearby?.cloakedShipsHint && (
                  <tr>
                    <td
                      colSpan={6}
                      className="border border-swu-border p-2 text-swu-muted"
                    >
                      Es befinden sich keine Schiffe in diesem Sektor.
                    </td>
                  </tr>
                )}
              {nearby?.escapePods?.map((pod) => (
                <tr key={`pod-${pod.id}`} data-target-type={pod.targetType}>
                  <td className="border border-swu-border p-1">
                    {pod.canSalvage && nearby.actionsAvailable && (
                      <button
                        type="button"
                        title="Rettungskapseln bergen"
                        onClick={() => salvagePod(pod.id)}
                      >
                        <img
                          src="/assets/buttons/b_up1.png"
                          alt="Rettungskapseln bergen"
                          className="inline size-5"
                        />
                      </button>
                    )}
                  </td>
                  <td className="border border-swu-border p-1">
                    {pod.icon ? (
                      <img
                        src={`${import.meta.env.VITE_ASSET_BASE_URL || '/assets'}/${pod.icon}`}
                        alt={pod.displayName}
                        className="inline size-5"
                      />
                    ) : (
                      '◌'
                    )}
                  </td>
                  <td className="border border-swu-border p-1" />
                  <td className="border border-swu-border p-1">
                    {pod.displayName} von <ShipName name={pod.originShipName} />
                  </td>
                  <td className="border border-swu-border p-1">
                    {pod.occupantCount} Insassen
                  </td>
                  <td className="border border-swu-border p-1">Niemand</td>
                </tr>
              ))}
              {(nearby?.wrecks.length ?? 0) > 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="border border-swu-border p-1 text-swu-muted"
                  >
                    Trümmerfelder
                  </td>
                </tr>
              )}
              {nearby?.wrecks.map((wreck) => (
                <tr key={wreck.id}>
                  <td className="border border-swu-border p-1">
                    {nearby.actionsAvailable && (
                      <button
                        type="button"
                        onClick={() => setWreck(wreck)}
                        title="Bergung"
                      >
                        <img
                          src="/assets/buttons/b_up1.png"
                          alt="Bergung"
                          className="inline size-5"
                        />
                      </button>
                    )}
                  </td>
                  <td className="border border-swu-border p-1">
                    <img
                      src={WRECK_IMAGE}
                      alt="Trümmerfeld"
                      className="h-[75px] w-auto max-w-none object-contain"
                    />
                  </td>
                  <td className="border border-swu-border p-1" />
                  <td className="border border-swu-border p-1">Trümmerfeld</td>
                  <td className="border border-swu-border p-1">{wreck.hull}</td>
                  <td className="border border-swu-border p-1" />
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
      {scanResult && (
        <TargetScanDialog
          result={scanResult}
          onClose={() => setScanResult(null)}
        />
      )}
      {wreck && (
        <WreckSalvageDialog
          shipId={shipId}
          wreck={wreck}
          onClose={() => setWreck(null)}
          onUpdate={onUpdate}
        />
      )}
      {messageTarget && (
        <QuickPmDialog
          recipient={{ name: messageTarget.username ?? messageTarget.name }}
          nearby={{
            shipId,
            targetId: messageTarget.id,
            targetName: messageTarget.name,
          }}
          onClose={() => setMessageTarget(null)}
        />
      )}
      {epsTarget && (
        <EpsTransferDialog
          shipId={shipId}
          target={epsTarget}
          onClose={() => setEpsTarget(null)}
          onTransfer={onUpdate}
        />
      )}
      {transfer && (
        <TransferDialog
          shipId={shipId}
          targetShipId={transfer.target.id}
          targetName={stripShipNameBbCode(transfer.target.name)}
          direction={transfer.direction}
          onClose={() => setTransfer(null)}
          onTransfer={onUpdate}
        />
      )}
    </section>
  );
}

function WreckSalvageDialog({
  shipId,
  wreck,
  onClose,
  onUpdate,
}: {
  shipId: number;
  wreck: {
    id: number;
    cargo: Array<{ commodityId: number; amount: number; name?: string | null }>;
    modules: Array<{ commodityId: number; amount: number; name?: string | null }>;
  };
  onClose: () => void;
  onUpdate: () => void;
}) {
  const [amounts, setAmounts] = useState<Record<number, number>>({});
  const setError = useToastSetter('error');
  async function salvage(commodityId: number, available: number) {
    const amount = Math.min(available, amounts[commodityId] ?? 1);
    try {
      await api.post(`/spacecraft/${shipId}/wrecks/${wreck.id}/recover-cargo`, {
        commodityId,
        amount,
      });
      onUpdate();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bergung fehlgeschlagen');
    }
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bergung"
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section className="w-full max-w-md border border-swu-border bg-swu-bg p-3 text-xs">
        <header className="mb-2 flex justify-between border-b border-swu-border pb-2">
          <h3 className="font-bold text-swu-primary">Bergung</h3>
          <button type="button" onClick={onClose}>
            Schließen
          </button>
        </header>
        {wreck.cargo.length === 0 && wreck.modules.length === 0 ? (
          <p className="text-swu-muted">Keine bergbare Fracht.</p>
        ) : (
          [
            ...wreck.cargo.map((item) => ({ ...item, kind: 'Ware' })),
            ...wreck.modules.map((item) => ({ ...item, kind: 'Modul' })),
          ].map((item) => (
            <div
              key={`${item.kind}-${item.commodityId}`}
              className="flex items-center gap-2 border-b border-swu-border py-2"
            >
              <img
                src={commodityImage(item.commodityId)}
                alt=""
                className="size-6 object-contain"
              />
              <span className="flex-1">
                {item.kind} {item.name ?? `#${item.commodityId}`}: {item.amount}
              </span>
              <input
                aria-label={`Menge Ware ${item.commodityId}`}
                type="number"
                min={1}
                max={item.amount}
                value={amounts[item.commodityId] ?? 1}
                onChange={(event) =>
                  setAmounts((current) => ({
                    ...current,
                    [item.commodityId]: Math.max(
                      1,
                      Number(event.target.value) || 1,
                    ),
                  }))
                }
                className="w-16 border border-swu-border bg-black px-1"
              />
              <button
                type="button"
                onClick={() => void salvage(item.commodityId, item.amount)}
                className="border border-swu-accent px-2 py-0.5"
              >
                Bergen
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
