import { OpenSeasonalAnomalyButton } from './OpenSeasonalAnomalyButton';
import { ShipName } from '../ShipName';
import { BbCodeText, COLONY_MESSAGE_BB_TAGS } from '../BbCodeText';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type {
  CartographyPlanDto,
  SpacecraftBuoyDto,
  SpacecraftDetailDto,
  SpacecraftFieldContextDto,
  SpacecraftRuntimeSystemsDto,
  SpacecraftWormholePassageResultDto,
  SpacecraftOrbitOrderMode,
  SpacecraftOrbitOrderResultDto,
  SpacecraftOrbitOrderStopResultDto,
} from '@swuniverse/shared';
import { PlanetImg } from '../PlanetImg';
import { HoverIcon } from '../HoverIcon';
import { formatAnomaly } from '../starmap/AnomalyMarker';
import {
  planetThumbnail,
  starTileImage,
  systemTypeImage,
} from '../../lib/assets';
import { api } from '../../services/api';
import { ColonizationDialog } from './ColonizationDialog';
import { TransferDialog } from './TransferDialog';
import { ColonyScanDialog, type ColonyScan } from './ColonyScanDialog';
import { combatReportLines, combatReportsLines, type CombatReport } from './CombatReportDialog';
import { QuickPmDialog } from '../messaging/QuickPmDialog';
import { useToastSetter } from '../Toast';

type SectorScanResult = {
  field: {
    x: number;
    y: number;
    fieldType: { id: number; name: string };
    movementEnergyCost: number;
    damage: number;
    specialDamage: number;
    effects: string[];
    celestialObject: {
      name: string | null;
      classId: number | null;
      objectType?: number;
      shielded?: boolean;
    } | null;
    starSystem?: {
      id: number;
      name: string | null;
      systemTypeId: number;
      systemTypeName: string | null;
    } | null;
  };
  discovery?: {
    discovered: boolean;
    prestigeAwarded: number;
    name: string;
  } | null;
  signatures: Array<{
    id: number;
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
  buoys?: SpacecraftBuoyDto[];
};

type SubspaceAnalysisResult = {
  signatureId: number;
  spacecraftId: number;
  spacecraftName: string | null;
  energy: number;
};

/** STU `GradientColor`: green → yellow → red as `value` moves from `lowest` to `highest`. */
export function gradientColor(value: number, lowest: number, highest: number): string {
  const diff = highest - lowest;
  const percent =
    diff === 0 ? (value <= lowest ? 0 : 100) : Math.min(100, (100 / diff) * (value - lowest));
  const [from, to, part] =
    percent <= 50
      ? [[0x00, 0xff, 0x00], [0xff, 0xd5, 0x00], percent * 2]
      : [[0xff, 0xd5, 0x00], [0xff, 0x00, 0x00], (percent - 50) * 2];
  return `#${from
    .map((channel, index) =>
      Math.round(channel + ((to[index] - channel) * part) / 100)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** STU `influenceArea` macro in `control_mid.twig`. */
function TerritoryLine({
  territory,
}: {
  territory: NonNullable<SpacecraftFieldContextDto['information']['territory']>;
}) {
  const kind = territory.administrated ? 'Einflussbereich' : 'Territorium';
  return territory.allianceId != null ? (
    <Link
      to={`/alliances/${territory.allianceId}`}
      className="block text-swu-primary hover:text-swu-accent hover:underline"
    >
      {kind} der Allianz <BbCodeText as="span" inlineOnly text={territory.allianceName ?? ''} />
    </Link>
  ) : (
    <Link
      to={`/players/${territory.playerId}`}
      className="block text-swu-primary hover:text-swu-accent hover:underline"
    >
      {kind} des Siedlers <BbCodeText as="span" inlineOnly text={territory.playerName} />
    </Link>
  );
}

export function FieldContextPanel({
  shipId,
  context,
  onUpdate,
  canColonize = false,
  onColonized,
  onLanded,
  runtimeSystems,
  canDropBuoy = true,
  isShuttle = false,
  onActionResult,
  cartography = null,
  cartographyLoading = false,
  cartographyError = null,
  onCartographyChange,
}: {
  shipId: number;
  context: SpacecraftFieldContextDto | null;
  onUpdate: () => Promise<void> | void;
  canColonize?: boolean;
  onColonized?: (colonyId: number) => void;
  onLanded?: (colonyId: number) => void;
  runtimeSystems?: SpacecraftRuntimeSystemsDto;
  /** STU `hasStoredBuoy`: a buoy is in the ship's storage. */
  canDropBuoy?: boolean;
  /** Shuttles land through the shuttle endpoint (STU colony block "Landen"). */
  isShuttle?: boolean;
  /** Colony attack results go to the page's Meldungsbox. */
  onActionResult: (lines: string[]) => void;
  /** Loaded once by the page, which also feeds the navigation panel. */
  cartography?: CartographyPlanDto | null;
  cartographyLoading?: boolean;
  cartographyError?: string | null;
  onCartographyChange?: (plan: CartographyPlanDto) => void;
}) {
  const navigate = useNavigate();
  const [transfer, setTransfer] = useState<'TO_SHIP' | 'TO_COLONY' | null>(
    null,
  );
  const [leaving, setLeaving] = useState(false);
  const [scan, setScan] = useState<{
    result: SectorScanResult;
    energyCost: number;
    contextIdentity: string;
  } | null>(null);
  const [scanPending, setScanPending] = useState(false);
  const scanPendingRef = useRef(false);
  const scanRequest = useRef(0);
  const [analysisPendingId, setAnalysisPendingId] = useState<number | null>(null);
  const analysisPendingRef = useRef(false);
  const analysisRequest = useRef(0);
  const [selectedSignatureId, setSelectedSignatureId] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<SubspaceAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const contextIdentity = `${shipId}:${context?.starSystem?.id ?? ''}:${context?.region?.id ?? ''}:${context?.coordinates.x ?? ''}:${context?.coordinates.y ?? ''}`;
  const currentContextIdentity = useRef(contextIdentity);
  if (currentContextIdentity.current !== contextIdentity) {
    currentContextIdentity.current = contextIdentity;
    scanRequest.current++;
    analysisRequest.current++;
    scanPendingRef.current = false;
    analysisPendingRef.current = false;
  }
  const [message, setMessage] = useState<{
    colonyName: string;
    message: string | null;
  } | null>(null);
  const [colonyScan, setColonyScan] = useState<ColonyScan | null>(null);
  const [colonyPmOpen, setColonyPmOpen] = useState(false);
  const [attackSelection, setAttackSelection] = useState(false);
  const [colonizationOpen, setColonizationOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [landing, setLanding] = useState(false);
  const setError = useToastSetter('error');
  const setWarning = useToastSetter('warning');
  const [cartographyDialog, setCartographyDialog] = useState<
    'PLAN' | 'FINALIZE' | null
  >(null);
  const [regionOpen, setRegionOpen] = useState<'MAP' | 'ADMIN' | null>(null);
  const [selectedWormholeId, setSelectedWormholeId] = useState<number | null>(
    null,
  );
  const [enteringWormhole, setEnteringWormhole] = useState(false);
  const [orbitBusy, setOrbitBusy] = useState(false);
  const [buoys, setBuoys] = useState<SpacecraftBuoyDto[]>(context?.buoys ?? []);
  const [buoyDropOpen, setBuoyDropOpen] = useState(false);
  const [buoyText, setBuoyText] = useState('');
  const setBuoyError = useToastSetter('error');
  const [buoyBusy, setBuoyBusy] = useState(false);
  const [analysedBuoy, setAnalysedBuoy] = useState<SpacecraftBuoyDto | null>(null);

  useEffect(() => {
    setBuoys(context?.buoys ?? []);
  }, [context]);

  useEffect(() => {
    setScan(null);
    setScanPending(false);
    setAnalysisPendingId(null);
    setSelectedSignatureId(null);
    setAnalysis(null);
    setAnalysisError(null);
    setCartographyDialog(null);
  }, [contextIdentity]);

  const showsCartography = Boolean(context?.starSystem || context?.region);
  useEffect(() => {
    if (cartographyError && showsCartography)
      setActionMessage({ title: 'Kartographie', message: cartographyError });
  }, [cartographyError, showsCartography]);

  useEffect(() => {
    const availableIds =
      context?.wormholePassages?.map((passage) => passage.id) ?? [];
    if (!availableIds.includes(selectedWormholeId ?? -1)) {
      setSelectedWormholeId(availableIds[0] ?? null);
    }
  }, [context?.wormholePassages, selectedWormholeId]);

  async function confirmCartographyAction() {
    if (cartographyDialog !== 'PLAN' && cartographyDialog !== 'FINALIZE')
      return;
    const finalizing = cartographyDialog === 'FINALIZE';
    try {
      const plan = await api.post<CartographyPlanDto>(
        `/spacecraft/${shipId}/cartography${finalizing ? '/finalize' : ''}`,
        {},
      );
      onCartographyChange?.(plan);
      setCartographyDialog(null);
      await onUpdate();
    } catch (err: unknown) {
      setCartographyDialog(null);
      setActionMessage({
        title: 'Kartographie',
        message:
          err instanceof Error
            ? err.message
            : 'Kartographieaktion fehlgeschlagen',
      });
    }
  }

  /** Starts or ends the fleet-wide orbit order; the server decides availability. */
  async function changeOrbitOrder(mode: SpacecraftOrbitOrderMode | null) {
    setOrbitBusy(true);
    try {
      const result = mode
        ? await api.post<SpacecraftOrbitOrderResultDto>(`/spacecraft/${shipId}/orbit-order`, { mode })
        : await api.delete<SpacecraftOrbitOrderStopResultDto>(`/spacecraft/${shipId}/orbit-order`);
      setActionMessage({ title: 'Orbitauftrag', message: result.message });
    } catch (err: unknown) {
      setActionMessage({
        title: 'Orbitauftrag',
        message: err instanceof Error ? err.message : 'Orbitauftrag fehlgeschlagen',
      });
    } finally {
      setOrbitBusy(false);
      await onUpdate();
    }
  }

  async function scanSector() {
    if (scanPendingRef.current) return;
    const requestShipId = shipId;
    const requestIdentity = contextIdentity;
    const requestId = ++scanRequest.current;
    analysisRequest.current++;
    analysisPendingRef.current = false;
    setAnalysisPendingId(null);
    scanPendingRef.current = true;
    setScanPending(true);
    setScan(null);
    setError(null);
    setAnalysis(null);
    setSelectedSignatureId(null);
    setAnalysisError(null);
    try {
      const result = await api.post<{
        result: SectorScanResult;
        energyCost: number;
      }>(`/spacecraft/${requestShipId}/sector-scan`, {});
      if (currentContextIdentity.current === requestIdentity && scanRequest.current === requestId) {
        setScan({ ...result, contextIdentity: requestIdentity });
        void onUpdate();
      }
    } catch (err: unknown) {
      if (currentContextIdentity.current === requestIdentity && scanRequest.current === requestId) {
        setActionMessage({
          title: 'Sektor-Scan',
          message:
            err instanceof Error ? err.message : 'Sektor-Scan fehlgeschlagen',
        });
      }
    } finally {
      if (scanRequest.current === requestId) {
        scanPendingRef.current = false;
        setScanPending(false);
      }
    }
  }

  async function analyzeSubspace(signatureId: number) {
    if (analysisPendingRef.current || !scan || !canAnalyzeSubspace(runtimeSystems)) return;
    const requestIdentity = contextIdentity;
    const requestShipId = shipId;
    const requestId = ++analysisRequest.current;
    analysisPendingRef.current = true;
    setAnalysisPendingId(signatureId);
    setSelectedSignatureId(signatureId);
    setAnalysis(null);
    setAnalysisError(null);
    try {
      const result = await api.post<SubspaceAnalysisResult>(
        `/spacecraft/${requestShipId}/subspace-analysis/${signatureId}`,
        {},
      );
      if (currentContextIdentity.current === requestIdentity && analysisRequest.current === requestId) {
        setAnalysis(result);
        void onUpdate();
      }
    } catch (err: unknown) {
      if (currentContextIdentity.current === requestIdentity && analysisRequest.current === requestId) {
        setAnalysisError(err instanceof Error ? err.message : 'Subraumanalyse fehlgeschlagen');
      }
    } finally {
      if (analysisRequest.current === requestId) {
        analysisPendingRef.current = false;
        setAnalysisPendingId(null);
      }
    }
  }

  // The page only reloads the field context on movement, so buoys are refreshed here.
  async function reloadBuoys() {
    const fresh = await api.get<SpacecraftFieldContextDto>(
      `/spacecraft/${shipId}/field-context`,
      { cache: 'no-store' },
    );
    const next = fresh?.buoys ?? [];
    setBuoys(next);
    setScan((current) =>
      current && { ...current, result: { ...current.result, buoys: next } },
    );
  }

  async function dropBuoy() {
    setBuoyBusy(true);
    setBuoyError(null);
    try {
      await api.post(`/spacecraft/${shipId}/buoys`, { text: buoyText.trim() });
      setBuoyDropOpen(false);
      setBuoyText('');
      await Promise.all([reloadBuoys(), onUpdate()]);
    } catch (err: unknown) {
      setBuoyError(err instanceof Error ? err.message : 'Boje konnte nicht gesetzt werden');
    } finally {
      setBuoyBusy(false);
    }
  }

  async function pickUpBuoy(buoyId: number) {
    setBuoyBusy(true);
    try {
      await api.post(`/spacecraft/${shipId}/buoys/${buoyId}/pick-up`, {});
      await Promise.all([reloadBuoys(), onUpdate()]);
    } catch (err: unknown) {
      setActionMessage({
        title: 'Boje aufbringen',
        message: err instanceof Error ? err.message : 'Boje konnte nicht aufgebracht werden',
      });
    } finally {
      setBuoyBusy(false);
    }
  }

  function closeSectorScan() {
    analysisRequest.current++;
    analysisPendingRef.current = false;
    setAnalysisPendingId(null);
    setScan(null);
  }
  async function scanColony() {
    if (!context?.colony) return;
    setError(null);
    try {
      setColonyScan(
        await api.post<ColonyScan>(`/spacecraft/${shipId}/colony-scan`, {
          colonyId: context.colony.id,
        }),
      );
      onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Kolonie-Scan fehlgeschlagen',
      );
    }
  }

  async function openColonyAttack() {
    if (!context?.colony?.canAttack) return;
    setError(null);
    try {
      setColonyScan(
        await api.post<ColonyScan>(`/spacecraft/${shipId}/colony-scan`, {
          colonyId: context.colony.id,
        }),
      );
      setAttackSelection(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kolonieoberfläche nicht verfügbar');
    }
  }

  async function attackColonyField(fieldIndex: number) {
    if (!context?.colony) return;
    setError(null);
    try {
      const report = await api.post<Parameters<typeof combatReportLines>[0] & { summary?: string }>(
        '/combat/attack-colony',
        { attackerId: shipId, colonyId: context.colony.id, fieldIndex },
      );
      // STU fleet attack: only "Angriff durchgeführt", the log arrives as a message.
      onActionResult(report.summary ? [report.summary] : combatReportLines(report));
      setColonyScan(null);
      setAttackSelection(false);
      await onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kolonieangriff fehlgeschlagen');
    }
  }

  async function showMessage() {
    if (!context?.colony) return;
    setError(null);
    try {
      setMessage(
        await api.get<{ colonyName: string; message: string | null }>(
          `/spacecraft/${shipId}/communications/colony-message?colonyId=${context.colony.id}`,
        ),
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Koloniebotschaft nicht verfügbar',
      );
    }
  }

  const canLand =
    context?.colony?.canLand === true ||
    (isShuttle && context?.colony?.isOwn === true);
  async function landShip() {
    if (!context?.colony || !canLand || landing) return;
    setLanding(true);
    setError(null);
    try {
      await (isShuttle
        ? api.post(`/spacecraft/${shipId}/shuttles/land`, { colonyId: context.colony.id })
        : api.post(`/colonies/${context.colony.id}/ships/${shipId}/land`, {}));
      onLanded?.(context.colony.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Landen fehlgeschlagen');
      setLanding(false);
    }
  }
  async function enterWormhole() {
    if (selectedWormholeId == null || enteringWormhole) return;
    setEnteringWormhole(true);
    setError(null);
    let result: SpacecraftWormholePassageResultDto;
    try {
      result = await api.post<SpacecraftWormholePassageResultDto>(
        `/spacecraft/${shipId}/wormhole/enter`,
        { wormholeId: selectedWormholeId },
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Wurmlochpassage fehlgeschlagen',
      );
      setEnteringWormhole(false);
      return;
    }
    for (const left of result.leftFleet ?? [])
      setWarning(`${left.name} hat die Flotte verlassen: ${left.reason}`);
    const fight = combatReportsLines(result.combatReports);
    if (fight.length) {
      // Stay on the ship so the alert fight at the exit can be read.
      onActionResult(fight);
      await onUpdate();
      setEnteringWormhole(false);
      return;
    }
    try {
      await onUpdate();
      const ship = await api.get<SpacecraftDetailDto>(`/spacecraft/${shipId}`, {
        cache: 'no-store',
      });
      const location = ship.location;
      const layerId = location.layerId;
      const x =
        location.scope === 'GALAXY' ? location.x : location.galaxyX;
      const y =
        location.scope === 'GALAXY' ? location.y : location.galaxyY;
      if (layerId != null && x != null && y != null) {
        navigate(`/starmap?layer=${layerId}&x=${x}&y=${y}`);
      } else {
        setError(
          `Passage abgeschlossen (Position ${result.locationId}), Kartenposition konnte nicht ermittelt werden.`,
        );
      }
    } catch (err: unknown) {
      setError(
        `Passage abgeschlossen, aber die bestätigte Schiffsposition konnte nicht geladen werden: ${err instanceof Error ? err.message : 'unbekannter Fehler'}`,
      );
    } finally {
      setEnteringWormhole(false);
    }
  }

  async function enterSystem() {
    setLeaving(true);
    setError(null);
    try {
      const result = await api.post<{ combatReports?: CombatReport[] }>(`/spacecraft/${shipId}/enter-system`, {});
      const lines = combatReportsLines(result?.combatReports);
      if (lines.length) onActionResult(lines);
      await onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'System konnte nicht betreten werden',
      );
    } finally {
      setLeaving(false);
    }
  }

  async function leaveSystem() {
    setLeaving(true);
    setError(null);
    try {
      const result = await api.post<{ combatReports?: CombatReport[] }>(`/spacecraft/${shipId}/leave-system`, {});
      const lines = combatReportsLines(result?.combatReports);
      if (lines.length) onActionResult(lines);
      await onUpdate();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'System konnte nicht verlassen werden',
      );
    } finally {
      setLeaving(false);
    }
  }

  if (!context) return null;
  // STU control_mid.twig: the right cell exists only in/over a system or over a wormhole.
  const hasSystemColumn = Boolean(
    context.starSystem ||
      context.information.entrySystem ||
      context.wormholePassages?.length,
  );
  const regionInfo =
    regionOpen === 'MAP' ? context.region : regionOpen === 'ADMIN' ? context.adminRegion : null;
  return (
    <section className="space-y-3 text-xs">
      <div className="border border-swu-border bg-swu-surface">
        <div className={`grid border-b border-swu-border ${hasSystemColumn ? 'grid-cols-2' : ''}`}>
          <h3 className="px-3 py-1 text-center font-bold text-swu-primary">
            Informationen
          </h3>
          {hasSystemColumn && (
            <h3 className="border-l border-swu-border px-3 py-1 text-center font-bold text-swu-primary">
              {context.starSystem || context.information.entrySystem ? 'Sternensystem' : 'Wurmloch'}
            </h3>
          )}
        </div>
        <div className={`grid ${hasSystemColumn ? 'grid-cols-2' : ''}`}>
          <div className="min-w-0 space-y-2 p-2">
            <button
              type="button"
              disabled={scanPending}
              onClick={() => void scanSector()}
              className="inline-flex items-center gap-1 text-swu-primary hover:text-swu-accent disabled:opacity-40"
            >
              <img src="/assets/buttons/lupe1.png" alt="" className="size-5" />
              {scanPending ? 'Sektor-Scan läuft …' : `Sektor ${context.coordinates.x}|${context.coordinates.y} scannen`}
            </button>
            {canDropBuoy && (
              <button
                type="button"
                onClick={() => {
                  setBuoyError(null);
                  setBuoyDropOpen(true);
                }}
                className="block text-swu-primary hover:text-swu-accent"
              >
                Boje setzen
              </button>
            )}
            {(context.starSystem || context.region) && (
              <CartographyStatus
                plan={cartography}
                loading={cartographyLoading}
                labActive={runtimeSystems?.ASTROMETRY_LAB?.active === true}
                onPlan={() => setCartographyDialog('PLAN')}
                onFinalize={() => setCartographyDialog('FINALIZE')}
              />
            )}
            {runtimeSystems?.TACHYON_SCANNER?.active && runtimeSystems.TACHYON_SCANNER.integrity > 0 && (
              <TachyonScanLine
                key={contextIdentity}
                shipId={shipId}
                coordinates={context.coordinates}
                onUpdate={onUpdate}
              />
            )}
            {context.adminRegion && (
              <RegionInfoButton name={context.adminRegion.name} onClick={() => setRegionOpen('ADMIN')} />
            )}
            {context.region && (
              <RegionInfoButton name={context.region.name} onClick={() => setRegionOpen('MAP')} />
            )}
            {context.information.territory && (
              <TerritoryLine territory={context.information.territory} />
            )}
            {context.anomalies?.map((anomaly, index) => (
              <span
                key={`${anomaly.type}-${index}`}
                className="block text-fuchsia-300"
              >
                Anomalie: {formatAnomaly(anomaly)}
                <OpenSeasonalAnomalyButton shipId={shipId} anomaly={anomaly} onUpdate={onUpdate} />
              </span>
            ))}
            {context.information.nearbyAnomalyDistance != null && (
              <span
                className="inline-block px-1"
                style={{
                  border: `2px solid ${gradientColor(
                    context.information.nearbyAnomalyDistance,
                    (context.information.sensorRange ?? 0) * 2,
                    0,
                  )}`,
                }}
                title="Es wurde eine Anomalie in der Nähe detektiert"
              >
                Anomalie in der Nähe
              </span>
            )}
          </div>
          {hasSystemColumn && (
          <div className="min-w-0 space-y-2 border-l border-swu-border p-2">
            {context.starSystem ? (
              <div className="flex flex-col items-start gap-1">
                <Link
                  to={`/database/systems/${context.starSystem.id}`}
                  className="inline-flex items-center gap-1 text-swu-primary hover:text-swu-accent hover:underline"
                >
                  {context.starSystem.systemTypeId != null && (
                    <img
                      src={systemTypeImage(context.starSystem.systemTypeId)}
                      alt=""
                      className="size-5 object-contain"
                    />
                  )}
                  {context.starSystem.name}
                </Link>
                {/* STU control_mid.twig: "verlassen" only with a warp drive; other reasons on click. */}
                {runtimeSystems?.WARPDRIVE && (
                <button
                  type="button"
                  disabled={leaving}
                  onClick={() => void leaveSystem()}
                  className="inline-flex items-center gap-1 text-swu-muted hover:text-swu-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <img
                    src="/assets/buttons/sysleave1.png"
                    alt=""
                    className="size-5"
                  />
                  System verlassen
                </button>
                )}
              </div>
            ) : context.information.entrySystem ? (
              <>
                <div className="flex items-center gap-1 text-swu-primary">
                  {context.information.entrySystem.systemTypeId != null && (
                    <img
                      src={systemTypeImage(
                        context.information.entrySystem.systemTypeId,
                      )}
                      alt=""
                      className="size-5 object-contain"
                    />
                  )}
                  {context.information.entrySystem.name}
                </div>
                {runtimeSystems?.WARPDRIVE && (
                <button
                  type="button"
                  disabled={leaving}
                  onClick={() => void enterSystem()}
                  className="inline-flex items-center gap-1 text-swu-muted hover:text-swu-accent disabled:opacity-40"
                >
                  <img
                    src="/assets/buttons/sysenter1.png"
                    alt=""
                    className="size-5"
                  />
                  einfliegen
                </button>
                )}
              </>
            ) : null}
            {context.wormholePassages?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="wormhole-passage" className="text-swu-muted">
                  Wurmlochpassage
                </label>
                <select
                  id="wormhole-passage"
                  value={selectedWormholeId ?? ''}
                  disabled={enteringWormhole}
                  onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                    setSelectedWormholeId(Number(event.target.value))
                  }
                  className="max-w-full border border-swu-border bg-swu-bg px-1 py-0.5 text-swu-primary"
                >
                  {context.wormholePassages.map((passage) => (
                    <option key={passage.id} value={passage.id}>
                      {passage.name ?? `Wurmloch ${passage.id}`} — {passage.targetLayer.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={selectedWormholeId == null || enteringWormhole}
                  onClick={() => void enterWormhole()}
                  className="text-swu-primary hover:text-swu-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {enteringWormhole ? 'Wurmlochpassage läuft…' : 'Wurmloch betreten'}
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
      {buoys.length > 0 && (
        <BuoyTable
          buoys={buoys}
          busy={buoyBusy}
          onPickUp={(buoyId) => void pickUpBuoy(buoyId)}
          onAnalyse={setAnalysedBuoy}
        />
      )}
      {(context.colony ||
        context.information.colonizationTarget ||
        context.orbitOrder) && (
        <div className="border border-swu-border bg-swu-surface">
          <h3 className="border-b border-swu-border px-3 py-1 text-center font-bold text-swu-primary">
            {context.colony?.planetName ??
              context.information.colonizationTarget?.name ??
              'Unbekannter Himmelskörper'}
          </h3>
          <div className="grid grid-cols-2">
            {context.colony ? (
              <div className="min-w-0 space-y-1 p-2">
                <div className="flex items-center gap-1">
                  {context.colony.classId != null && (
                    <img
                      src={planetThumbnail(context.colony.classId)}
                      alt=""
                      className="size-4 object-contain"
                    />
                  )}
                  {context.colony.isOwn ? (
                    <Link
                      to={`/colonies?selected=${context.colony.id}`}
                      className="text-swu-primary hover:text-swu-accent"
                    >
                      <BbCodeText text={context.colony.name} as="span" inlineOnly />
                    </Link>
                  ) : (
                    <span className="text-swu-primary">
                      <BbCodeText text={context.colony.name} as="span" inlineOnly />
                    </span>
                  )}
                  {!context.colony.isOwn && context.colony.owner && (
                    <button
                      type="button"
                      onClick={() => setColonyPmOpen(true)}
                      title={`Nachricht an ${context.colony.owner.name} verfassen`}
                    >
                      <img
                        src="/assets/buttons/msg1.png"
                        alt="Nachricht"
                        className="inline size-4"
                      />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void showMessage()}
                  title="Koloniebotschaft anzeigen"
                  className="border border-swu-border px-1 text-swu-primary"
                >
                  ?
                </button>
              </div>
            ) : (
              <div className="min-w-0 p-2">
                {context.information.colonizationTarget && (
                  <span className="inline-flex items-center gap-1 text-swu-primary">
                    {context.information.colonizationTarget.classId != null && (
                      <img
                        src={planetThumbnail(
                          context.information.colonizationTarget.classId,
                        )}
                        alt=""
                        className="size-4 object-contain"
                      />
                    )}
                    {context.information.colonizationTarget.className ??
                      'Unbekannter Himmelskörper'}
                  </span>
                )}
              </div>
            )}
            <div className="flex min-w-0 flex-wrap items-start gap-2 border-l border-swu-border p-2">
              {context.colony && (
                <>
                  {context.colony.canSurfaceScan && (
                    <button
                      type="button"
                      onClick={() => void scanColony()}
                      title="Kolonieoberfläche scannen"
                      className="inline-flex items-center gap-1 text-swu-muted hover:text-swu-accent"
                    >
                      <img
                        src="/assets/buttons/lupe1.png"
                        alt=""
                        className="size-5"
                      />
                      Scannen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTransfer('TO_COLONY')}
                    title="Fracht zur Kolonie entladen"
                  >
                    <img
                      src="/assets/buttons/b_down1.png"
                      alt="Entladen"
                      className="size-5"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransfer('TO_SHIP')}
                    title="Fracht von der Kolonie verladen"
                  >
                    <img
                      src="/assets/buttons/b_up1.png"
                      alt="Verladen"
                      className="size-5"
                    />
                  </button>
                  {!context.colony.isOwn && (
                    <button
                      type="button"
                      disabled={!context.colony.canAttack}
                      title={context.colony.attackReason ?? undefined}
                      onClick={() => void openColonyAttack()}
                      className="px-1 text-red-300 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Kolonie angreifen
                    </button>
                  )}
                  {canLand && (
                    <button
                      type="button"
                      disabled={landing}
                      onClick={() => void landShip()}
                      title="Schiff auf der Kolonie landen"
                      className="px-1 text-swu-muted hover:text-swu-accent disabled:opacity-40"
                    >
                      Landen
                    </button>
                  )}
                </>
              )}
              {canColonize &&
                context.information.colonizationTarget?.isColonizable && (
                <button
                  type="button"
                  onClick={() => setColonizationOpen(true)}
                  className="inline-flex items-center gap-1 text-left text-swu-muted hover:text-swu-accent"
                >
                  {context.information.colonizationTarget.classId != null && (
                    <img
                      src={planetThumbnail(
                        context.information.colonizationTarget.classId,
                      )}
                      alt=""
                      className="size-4 object-contain"
                    />
                  )}
                  {context.information.colonizationTarget.isAbandoned
                    ? 'Ruinen übernehmen'
                    : 'Kolonie gründen'}
                </button>
              )}
              {context.orbitOrder && (
                <div className="flex gap-1" aria-label="Orbitauftrag">
                  {/* STU control_mid: icon buttons only; rejections arrive as the click's message. */}
                  {(context.orbitOrder.order
                    ? [
                        context.orbitOrder.order.mode === 'DEFEND'
                          ? { label: 'Verteidigung der Kolonie beenden', icon: 'defend1', hover: 'defend2', mode: null }
                          : { label: 'Blockierung der Kolonie beenden', icon: 'block1', hover: 'block2', mode: null },
                      ]
                    : [
                        { label: 'Kolonie verteidigen', icon: 'defend2', hover: 'defend1', mode: 'DEFEND' as const },
                        { label: 'Kolonie blockieren', icon: 'block2', hover: 'block1', mode: 'BLOCKADE' as const },
                      ]
                  ).map(({ label, icon, hover, mode }) => (
                    <button
                      key={label}
                      type="button"
                      disabled={orbitBusy}
                      title={label}
                      aria-label={label}
                      onClick={() => void changeOrbitOrder(mode)}
                      className="group disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <HoverIcon src={`/assets/buttons/${icon}.png`} hoverSrc={`/assets/buttons/${hover}.png`} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {colonizationOpen && context.information.colonizationTarget && (
        <ColonizationDialog
          shipId={shipId}
          celestialObjectId={
            context.information.colonizationTarget.celestialObjectId
          }
          planetName={context.information.colonizationTarget.name}
          isRuins={context.information.colonizationTarget.isAbandoned}
          onClose={() => setColonizationOpen(false)}
          onColonized={(colonyId) => onColonized?.(colonyId)}
        />
      )}
      {cartographyDialog && (
        <CartographyDialog
          mode={cartographyDialog}
          region={cartography?.targetType === 'REGION'}
          onClose={() => setCartographyDialog(null)}
          onConfirm={() => void confirmCartographyAction()}
        />
      )}
      {scan?.contextIdentity === contextIdentity && (
        <SectorScanDialog
          scan={scan}
          runtimeSystems={runtimeSystems}
          analysis={analysis}
          analysisError={analysisError}
          analysisPendingId={analysisPendingId}
          selectedSignatureId={selectedSignatureId}
          onAnalyze={(signatureId) => void analyzeSubspace(signatureId)}
          onClose={closeSectorScan}
          buoyBusy={buoyBusy}
          onPickUpBuoy={(buoyId) => void pickUpBuoy(buoyId)}
          onAnalyseBuoy={setAnalysedBuoy}
        />
      )}
      {buoyDropOpen && (
        <Dialog title="Boje setzen" label="Boje setzen" onClose={() => setBuoyDropOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void dropBuoy();
            }}
            className="space-y-2"
          >
            <label className="grid gap-1">
              Botschaft (1–60 Zeichen)
              <input
                value={buoyText}
                maxLength={60}
                onChange={(event) => setBuoyText(event.target.value)}
                className="border border-swu-border bg-swu-bg px-1 py-0.5 text-swu-primary"
              />
            </label>
            <p className="text-swu-muted">Verbraucht eine Sondenboje und 1 EPS.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBuoyDropOpen(false)}>
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={buoyBusy || buoyText.trim().length === 0}
                className="text-swu-primary disabled:opacity-40"
              >
                Setzen
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {regionInfo && (
        <RegionInfoDialog
          region={regionInfo}
          adminRegion={regionOpen === 'MAP' ? context.adminRegion : null}
          onClose={() => setRegionOpen(null)}
        />
      )}
      {actionMessage && (
        <Dialog
          title={actionMessage.title}
          label={actionMessage.title}
          onClose={() => setActionMessage(null)}
        >
          <p><BbCodeText text={actionMessage.message} as="span" inlineOnly /></p>
        </Dialog>
      )}
      {analysedBuoy && (
        <Dialog title="Bojenanalyse" label="Bojenanalyse" onClose={() => setAnalysedBuoy(null)}>
          <p className="whitespace-pre-wrap">{analysedBuoy.text}</p>
          <p className="mt-2">
            Besitzer: <span className="text-swu-primary">{analysedBuoy.ownerName}</span>
          </p>
        </Dialog>
      )}
      {colonyPmOpen && context?.colony?.owner && (
        <QuickPmDialog
          recipient={context.colony.owner}
          nearby={{
            shipId,
            targetId: context.colony.id,
            targetName: context.colony.name,
            targetType: 'COLONY',
          }}
          onClose={() => setColonyPmOpen(false)}
        />
      )}
      {colonyScan && (
        <ColonyScanDialog
          scan={colonyScan}
          onClose={() => {
            setColonyScan(null);
            setAttackSelection(false);
          }}
          onAttack={attackSelection ? (fieldIndex) => void attackColonyField(fieldIndex) : undefined}
        />
      )}
      {message && (
        <Dialog
          title={<BbCodeText text={message.colonyName} as="span" inlineOnly />}
          label="Koloniebotschaft"
          onClose={() => setMessage(null)}
        >
          {message.message ? (
            <BbCodeText
              text={message.message}
              className="whitespace-pre-wrap"
              allowedTags={COLONY_MESSAGE_BB_TAGS}
              allowExternalImages
            />
          ) : (
            <p>Keine Koloniebotschaft hinterlegt.</p>
          )}
        </Dialog>
      )}
      {transfer && context.colony && (
        <TransferDialog
          shipId={shipId}
          colonyId={context.colony.id}
          colonyName={context.colony.name}
          direction={transfer}
          onClose={() => setTransfer(null)}
          onTransfer={onUpdate}
        />
      )}
    </section>
  );
}

/**
 * STU `astroStates` macro (control_mid.twig): actions follow the active
 * Astrometrie-Labor (`getAstroState`); the backend reports other reasons on click.
 */
function CartographyStatus({
  plan,
  loading,
  labActive,
  onPlan,
  onFinalize,
}: {
  plan: CartographyPlanDto | null;
  loading: boolean;
  labActive: boolean;
  onPlan: () => void;
  onFinalize: () => void;
}) {
  if (loading)
    return <span className="block text-swu-muted">Kartographie wird geladen…</span>;
  if (!plan) return null;
  if (plan.status === 'NONE') return null;
  const region = plan.targetType === 'REGION';
  const type = region ? 'Region' : 'System';
  const mapLine = (text: string, icon = 'map2.png') => (
    <div className="flex items-start gap-1 text-swu-muted">
      <img src={`/assets/buttons/${icon}`} alt="" className="size-5 shrink-0" />
      <span className="leading-5">{text}</span>
    </div>
  );
  const mapAction = (text: string, onClick: () => void, icon: string) => (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-1 text-left text-swu-primary hover:text-swu-accent"
    >
      <img src={`/assets/buttons/${icon}`} alt="" className="size-5 shrink-0" />
      <span className="leading-5">{text}</span>
    </button>
  );
  if (plan.status === 'PLANNABLE') {
    if (labActive) return mapAction(`${type} kartographieren`, onPlan, 'map2.png');
    return region ? null : mapLine('System nicht kartographiert');
  }
  if (plan.status === 'PLANNED')
    return labActive
      ? mapLine(`Verbleibende Messpunkte: ${plan.remainingFieldIds.length}`)
      : mapLine(`Kartographierung ist geplant (${type})`);
  if (plan.status === 'MEASURED') {
    if (labActive)
      return mapAction(`Kartographierung finalisieren (${type})`, onFinalize, 'map1.png');
    return region ? null : mapLine(`Kartographierung ist geplant (${type})`);
  }
  if (plan.status === 'FINISHING') {
    const turnsLeft = Math.max(1, 3 - (plan.finalizationTick ?? 0));
    return mapLine(
      `Kartographierung wird finalisiert (noch ${turnsLeft} ${turnsLeft === 1 ? 'Tick' : 'Ticks'})`,
      'map1.png',
    );
  }
  if (plan.status === 'DONE' && plan.completionOutcome === 'INVALIDATED')
    return mapLine('Kartographie ohne Belohnung beendet');
  if (plan.status === 'DONE') return mapLine(`${type} ist kartographiert`, 'map1.png');
  return mapLine('Kartographiestatus unbekannt');
}

/** STU control_mid.twig: Tachyon-Scan line in "Informationen" while the tachyon scanner runs. */
function TachyonScanLine({
  shipId,
  coordinates,
  onUpdate,
}: {
  shipId: number;
  coordinates: { x: number; y: number };
  onUpdate: () => Promise<void> | void;
}) {
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const setError = useToastSetter('error');
  const load = useCallback(
    () =>
      api
        .get<{ tachyonScanExpiresAt?: number | null }>(`/spacecraft/${shipId}/lss-mode`)
        .then((result) => setExpiresAt(result?.tachyonScanExpiresAt ?? null))
        .catch(() => setExpiresAt(null)),
    [shipId],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function scan() {
    setPending(true);
    setError(null);
    try {
      await api.post(`/spacecraft/${shipId}/tachyon-scan`, {});
      await load();
      await onUpdate();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Scan fehlgeschlagen');
    } finally {
      setPending(false);
    }
  }
  const fresh = expiresAt != null && expiresAt > Date.now();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => void scan()}
      className="flex items-start gap-1 text-left text-swu-primary hover:text-swu-accent disabled:opacity-40"
    >
      <img src={`/assets/buttons/${fresh ? 'ascan1.png' : 'ascan.png'}`} alt="" className="size-5 shrink-0" />
      <span className="leading-5">
        Tachyon-Scan in Sektor {coordinates.x}|{coordinates.y} {fresh ? 'noch aktiv' : 'starten'}
      </span>
    </button>
  );
}

function CartographyDialog({
  mode,
  region = false,
  onClose,
  onConfirm,
}: {
  mode: 'PLAN' | 'FINALIZE';
  region?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const title =
    mode === 'PLAN'
      ? region
        ? 'Region kartographieren'
        : 'Kartographie planen'
      : 'Kartographie finalisieren';
  return (
    <Dialog title={title} label={title} onClose={onClose}>
      <p>
        {mode === 'PLAN'
          ? region
            ? 'Kartographie für diese Region planen?'
            : 'Kartographie für dieses System planen?'
          : 'Kartographie jetzt für 15 EPS finalisieren?'}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose}>
          Abbrechen
        </button>
        <button type="button" onClick={onConfirm} className="text-swu-primary">
          Bestätigen
        </button>
      </div>
    </Dialog>
  );
}

function SectorScanDialog({
  scan,
  runtimeSystems,
  analysis,
  analysisError,
  analysisPendingId,
  selectedSignatureId,
  onAnalyze,
  onClose,
  buoyBusy,
  onPickUpBuoy,
  onAnalyseBuoy,
}: {
  scan: { result: SectorScanResult; energyCost: number };
  runtimeSystems?: SpacecraftRuntimeSystemsDto;
  analysis: SubspaceAnalysisResult | null;
  analysisError: string | null;
  analysisPendingId: number | null;
  selectedSignatureId: number | null;
  onAnalyze: (signatureId: number) => void;
  onClose: () => void;
  buoyBusy: boolean;
  onPickUpBuoy: (buoyId: number) => void;
  onAnalyseBuoy: (buoy: SpacecraftBuoyDto) => void;
}) {
  const field = scan.result.field;
  const object = field.celestialObject;
  const starSystem = field.starSystem ?? null;
  const signatures = scan.result.signatures ?? [];
  const fadedSignatures = scan.result.fadedSignatures ?? {
    uncloaked: 0,
    cloaked: 0,
  };
  const scannerState = runtimeSystems?.SUBSPACE_SCANNER;
  const matrixState = runtimeSystems?.MATRIX_SCANNER;
  const canAnalyze = canAnalyzeSubspace(runtimeSystems);
  const analysisBlockedReason = !scannerState || scannerState.integrity <= 0
    ? 'Subraumfeldsensoren nicht verfügbar oder beschädigt'
    : scannerState.active !== true
      ? 'Subraumfeldsensoren sind ausgeschaltet'
      : !matrixState || matrixState.integrity <= 0
        ? 'Intakte Matrixsensoren werden benötigt'
        : null;
  return (
    <Dialog title="Sektor-Scan" label="Sektor-Scan" onClose={onClose}>
      {scan.result.discovery?.discovered && (
        <p className="mb-2 border border-emerald-400/50 bg-emerald-400/10 p-2 text-emerald-200">
          Neuer Datenbankeintrag: {scan.result.discovery.name} (+
          {scan.result.discovery.prestigeAwarded} Ansehen)
        </p>
      )}
      <div className="grid grid-cols-[64px_1fr] gap-3">
        {object?.classId != null ? (
          <PlanetImg
            classId={object.classId}
            name={object.name}
            objectType={object.objectType}
            shielded={object.shielded}
            thumbnail
            className="h-14 w-14 object-contain"
            emojiClassName="text-4xl"
          />
        ) : starSystem ? (
          <img
            src={systemTypeImage(starSystem.systemTypeId)}
            alt={starSystem.systemTypeName ?? ''}
            className="h-14 w-14 object-contain"
          />
        ) : (
          <img
            src={starTileImage(field.fieldType.id)}
            alt=""
            className="h-14 w-14 object-contain"
          />
        )}
        <div>
          <h4 className="border-b border-swu-border pb-1 font-bold text-swu-primary">
            {object?.name ??
              starSystem?.systemTypeName ??
              field.fieldType.name}
          </h4>
          <div className="mt-2 grid grid-cols-2 gap-y-1">
            <span className="text-swu-muted">Energiekosten</span>
            <span>{field.movementEnergyCost}</span>
            <span className="text-swu-muted">Schaden</span>
            <span className="inline-flex items-center gap-1">
              {field.specialDamage} ({field.damage})
              <img
                src="/assets/buttons/info2.png"
                alt="Direkter Einflugschaden bei Deflektorausfall"
                title="Direkter Einflugschaden (Schaden bei Deflektorausfall)"
                className="size-4"
              />
            </span>
          </div>
          {field.effects.length > 0 && (
            <div className="mt-2 border-t border-swu-border pt-2 text-swu-muted">
              Effekte: {field.effects.join(', ')}
            </div>
          )}
        </div>
      </div>
      {signatures.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left text-sm">
          <caption className="border border-swu-border bg-black/30 px-2 py-1 text-left font-bold text-swu-primary">
            Signaturen
          </caption>
          <thead>
            <tr className="border border-swu-border text-swu-muted">
              <th className="px-2 py-1">Klasse</th>
              <th className="px-2 py-1">Name</th>
              <th className="px-2 py-1">Richtung</th>
              <th className="px-2 py-1">Alter</th>
              <th className="px-2 py-1">Analyse</th>
            </tr>
          </thead>
          <tbody>
            {signatures.map((signature) => (
              <tr
                key={signature.id}
                className="border border-swu-border"
              >
                <td className="px-2 py-1">{signature.shipClassName ?? '?'}</td>
                <td className="px-2 py-1"><ShipName name={signature.spacecraftName ?? '?'} /></td>
                <td className="px-2 py-1">
                  {formatSignatureDirection(signature)}
                </td>
                <td className="px-2 py-1">
                  {formatSignatureAge(signature.createdAt)}
                </td>
                <td className="px-2 py-1">
                  <button
                    type="button"
                    disabled={
                      !canAnalyze ||
                      analysisPendingId !== null ||
                      analysis?.signatureId === signature.id
                    }
                    title={analysisBlockedReason ?? undefined}
                    onClick={() => onAnalyze(signature.id)}
                    className="text-swu-primary hover:text-swu-accent disabled:opacity-40"
                  >
                    {analysisPendingId === signature.id
                      ? 'Analysiere …'
                      : analysis?.signatureId === signature.id
                        ? 'Analysiert'
                        : 'Analysieren · 100 EPS'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-3 border border-swu-border bg-black/20 p-2 text-sm" aria-live="polite">
        <div className="font-bold text-swu-primary">Subraumanalyse</div>
        {selectedSignatureId === null ? (
          <p className="text-swu-muted">Keine Signatur ausgewählt.</p>
        ) : analysisPendingId === selectedSignatureId ? (
          <p>Signatur {selectedSignatureId} wird analysiert (100 EPS) …</p>
        ) : analysis?.signatureId === selectedSignatureId ? (
          <p>
            Signatur {analysis.signatureId} analysiert:{' '}
            {analysis.spacecraftName == null ? '?' : <ShipName name={analysis.spacecraftName} />}
            {' '}· {analysis.energy} EPS verbleibend.
          </p>
        ) : analysisError ? (
          <p role="alert" className="text-red-300">{analysisError}</p>
        ) : (
          <p className="text-swu-muted">Signatur {selectedSignatureId} ausgewählt.</p>
        )}
        {!canAnalyze && <p className="mt-1 text-swu-muted">{analysisBlockedReason}</p>}
      </div>
      {(fadedSignatures.uncloaked > 0 || fadedSignatures.cloaked > 0) && (
        <div className="mt-3 border border-swu-border bg-black/20 p-2 text-sm">
          <div className="font-bold text-swu-primary">
            Verblasste Signaturen
          </div>
          <div>Ungetarnt: {fadedSignatures.uncloaked}</div>
          <div>Getarnt: {fadedSignatures.cloaked}</div>
        </div>
      )}
      {(scan.result.buoys?.length ?? 0) > 0 && (
        <div className="mt-3">
          <BuoyTable
            buoys={scan.result.buoys ?? []}
            busy={buoyBusy}
            onPickUp={onPickUpBuoy}
            onAnalyse={onAnalyseBuoy}
          />
        </div>
      )}
    </Dialog>
  );
}

function BuoyTable({
  buoys,
  busy,
  onPickUp,
  onAnalyse,
}: {
  buoys: SpacecraftBuoyDto[];
  busy: boolean;
  onPickUp: (buoyId: number) => void;
  onAnalyse: (buoy: SpacecraftBuoyDto) => void;
}) {
  return (
    <table className="w-full border-collapse border border-swu-border bg-swu-surface text-left">
      <caption className="border border-swu-border bg-black/30 px-2 py-1 text-left font-bold text-swu-primary">
        Bojen
      </caption>
      <thead>
        <tr className="border border-swu-border text-swu-muted">
          <th className="px-2 py-1">Eigner</th>
          <th className="px-2 py-1">Botschaft</th>
          <th className="px-2 py-1">Datum</th>
          <th className="px-2 py-1" />
        </tr>
      </thead>
      <tbody>
        {buoys.map((buoy) => (
          <tr key={buoy.id} className="border border-swu-border">
            <td className="px-2 py-1">{buoy.ownerName}</td>
            <td className="px-2 py-1 break-words">{buoy.text}</td>
            <td className="px-2 py-1 whitespace-nowrap">
              {new Date(buoy.createdAt).toLocaleString('de-DE')}
            </td>
            <td className="px-2 py-1 whitespace-nowrap">
              <button
                type="button"
                disabled={busy}
                onClick={() => onPickUp(buoy.id)}
                className="text-swu-primary hover:text-swu-accent disabled:opacity-40"
              >
                Boje aufbringen · 1 EPS
              </button>{' '}
              <button
                type="button"
                onClick={() => onAnalyse(buoy)}
                className="text-swu-primary hover:text-swu-accent"
              >
                Analysieren
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function canAnalyzeSubspace(
  systems?: SpacecraftRuntimeSystemsDto,
): boolean {
  const scanner = systems?.SUBSPACE_SCANNER;
  const matrix = systems?.MATRIX_SCANNER;
  return scanner?.active === true && scanner.integrity > 0 && !!matrix && matrix.integrity > 0;
}

function formatSignatureDirection(
  signature: SectorScanResult['signatures'][number],
): string {
  const labels = {
    NORTH: 'Nord',
    EAST: 'Ost',
    SOUTH: 'Süd',
    WEST: 'West',
  } as const;
  if (signature.toDirection) return `nach ${labels[signature.toDirection]}`;
  if (signature.fromDirection) return `aus ${labels[signature.fromDirection]}`;
  return '?';
}

function formatSignatureAge(createdAt: string): string {
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000),
  );
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h`;
}

function RegionInfoButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 text-swu-primary hover:text-swu-accent hover:underline"
    >
      <img src="/assets/buttons/info1.png" alt="" className="size-5" />
      {name}
    </button>
  );
}

export function RegionInfoDialog({
  region,
  adminRegion,
  onClose,
}: {
  region: { name: string; description?: string | null };
  adminRegion?: { name: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog title={region.name} label="Regionsinfo" onClose={onClose}>
      <p className="whitespace-pre-wrap text-swu-muted">
        {region.description ?? 'Keine Beschreibung vorhanden.'}
      </p>
      {adminRegion && (
        <p className="mt-2">Verwaltungsregion: {adminRegion.name}</p>
      )}
      <Link
        to="/database?view=regions"
        className="mt-3 inline-block text-swu-primary hover:text-swu-accent hover:underline"
      >
        Datenbankeintrag öffnen
      </Link>
    </Dialog>
  );
}

export function Dialog({
  title,
  label,
  onClose,
  children,
}: {
  title: React.ReactNode;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
    >
      <section className="w-full max-w-md border border-swu-border bg-swu-bg p-3 text-xs">
        <header className="mb-2 flex justify-between border-b border-swu-border pb-2">
          <h3 className="font-bold text-swu-primary">{title}</h3>
          <button type="button" onClick={onClose}>
            Schließen
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
