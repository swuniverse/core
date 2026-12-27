import { useCallback, useState } from 'react';
import { ShipName } from '../ShipName';
import type { SpacecraftLssMode, StationSensorScanDto, StationSystemSensorScanDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { LssMap, type LocalMapResponse, type LocalMapSystem } from './LssMap';
import { useToastSetter } from '../Toast';
import { useLiveEffect } from '../../hooks/use-live-effect';

/** STU station view: LSS without flight controls; a sensor array scans the clicked field. */
export function StationLssPanel({
  stationId,
  isSensorArray,
  lssActive,
  lssMode,
  onUpdate,
}: {
  stationId: number;
  isSensorArray: boolean;
  /** Undefined when the station has no long-range sensors. */
  lssActive?: boolean;
  /** Chosen filter; a change reloads the map. */
  lssMode?: SpacecraftLssMode;
  onUpdate: () => Promise<void> | void;
}) {
  const [localMap, setLocalMap] = useState<LocalMapResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [scan, setScan] = useState<StationSensorScanDto | null>(null);
  const [systemScan, setSystemScan] = useState<StationSystemSensorScanDto | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const setScanError = useToastSetter('error');
  const [scanning, setScanning] = useState(false);

  const fetchLocalMap = useCallback(async () => {
    try {
      setLocalMap(await api.get<LocalMapResponse>(`/spacecraft/${stationId}/local-map`));
      setMapError(null);
    } catch (err: unknown) {
      setLocalMap(null);
      setMapError(err instanceof Error ? err.message : 'Sensordaten konnten nicht geladen werden');
    }
  }, [stationId]);

  useLiveEffect(() => {
    void fetchLocalMap();
  }, [fetchLocalMap, lssActive, lssMode]);

  // STU control_nav: the LSS on/off button sits in the corner of the sensor box.
  async function toggleLss() {
    try {
      await api.patch(`/spacecraft/${stationId}/systems/LONG_RANGE_SENSORS`, { active: !lssActive });
      await onUpdate();
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : 'Langstreckensensoren konnten nicht umgeschaltet werden');
    }
  }

  async function loadSystemScan(x: number, y: number) {
    try {
      setSystemScan(await api.get<StationSystemSensorScanDto>(`/spacecraft/${stationId}/system-sensor-scan?x=${x}&y=${y}`));
    } catch (err: unknown) {
      setSystemError(err instanceof Error ? err.message : 'Systemkarte konnte nicht geladen werden');
    }
  }

  async function sensorScan(x: number, y: number) {
    if (!isSensorArray || scanning) return;
    setScanning(true);
    setScan(null);
    setSystemScan(null);
    setSystemError(null);
    setScanError(null);
    try {
      const result = await api.post<StationSensorScanDto>(`/spacecraft/${stationId}/sensor-scan`, { x, y });
      setScan(result);
      if (result.field.starSystem) void loadSystemScan(x, y);
      await onUpdate();
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : 'Sensorscan fehlgeschlagen');
    } finally {
      setScanning(false);
    }
  }

  return (
    <section className="border border-swu-border bg-swu-surface p-2 text-xs" aria-label="Langstreckensensoren">
      <h3 className="mb-2 flex items-center gap-2 font-bold text-swu-primary">
        {lssActive !== undefined && (
          <button
            type="button"
            onClick={() => void toggleLss()}
            title={lssActive ? 'Langstreckensensoren deaktivieren' : 'Langstreckensensoren aktivieren'}
            aria-label={lssActive ? 'Langstreckensensoren deaktivieren' : 'Langstreckensensoren aktivieren'}
            className="border border-swu-border p-0.5 max-lg:min-w-6"
          >
            <img src={`/assets/buttons/${lssActive ? 'lss1.png' : 'lss2.png'}`} alt="" className="size-5 object-contain" />
          </button>
        )}
        Langstreckensensoren
      </h3>
      {localMap ? (
        <LssMap
          localMap={localMap}
          navTarget={null}
          onScanExpired={fetchLocalMap}
          onFieldClick={(x, y) => void sensorScan(x, y)}
        />
      ) : (
        <p className="text-red-300">{mapError ?? 'Lade Sensordaten …'}</p>
      )}
      <p className="mt-2 text-swu-muted">
        {isSensorArray
          ? 'Feld anklicken für einen Sensorscan (15 EPS).'
          : 'Sensorscans sind nur mit einer Sensorphalanx möglich.'}
      </p>
      {scan && (
        <SensorScanDialog
          scan={scan}
          systemScan={systemScan}
          systemError={systemError}
          onClose={() => {
            setScan(null);
            setSystemScan(null);
            setSystemError(null);
          }}
        />
      )}
    </section>
  );
}

const DIRECTIONS = { NORTH: 'Nord', EAST: 'Ost', SOUTH: 'Süd', WEST: 'West' } as const;

/** The whole system as the LSS map shows it: ships counted per field, no own position marker. */
function systemMapOf(scan: StationSystemSensorScanDto): LocalMapSystem {
  const counts = new Map<string, { x: number; y: number; count: number }>();
  for (const ship of scan.ships) {
    const key = `${ship.x},${ship.y}`;
    const entry = counts.get(key) ?? { x: ship.x, y: ship.y, count: 0 };
    counts.set(key, { ...entry, count: entry.count + 1 });
  }
  return {
    mode: 'system',
    systemId: scan.systemId,
    systemName: scan.systemName,
    systemTypeId: scan.systemTypeId,
    shipX: 0,
    shipY: 0,
    sensorRange: 0,
    bounds: { minX: 1, maxX: scan.maxX, minY: 1, maxY: scan.maxY },
    fields: scan.fields,
    stars: scan.stars,
    overlays: {
      signatures: [...counts.values()].map(({ x, y, count }) => ({ x, y, state: 'COUNT' as const, count })),
    },
    canEnterSystem: false,
    canLeaveSystem: false,
  };
}

function SensorScanDialog({
  scan,
  systemScan,
  systemError,
  onClose,
}: {
  scan: StationSensorScanDto;
  systemScan: StationSystemSensorScanDto | null;
  systemError: string | null;
  onClose: () => void;
}) {
  const { field } = scan;
  return (
    <div role="dialog" aria-modal="true" aria-label="Sensorscan" className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
      <section className="w-full max-w-lg border border-swu-border bg-swu-bg p-3 text-xs">
        <header className="mb-2 flex justify-between border-b border-swu-border pb-2">
          <h3 className="font-bold text-swu-primary">
            Sensorscan {field.x}|{field.y}
          </h3>
          <button type="button" onClick={onClose}>
            Schließen
          </button>
        </header>
        <div className="grid grid-cols-2 gap-y-1">
          <span className="text-swu-muted">Feld</span>
          <span>{field.fieldType.name}</span>
          {field.celestialObject && (
            <>
              <span className="text-swu-muted">Objekt</span>
              <span>{field.celestialObject.name ?? 'Unbekannter Himmelskörper'}</span>
            </>
          )}
          {field.starSystem && (
            <>
              <span className="text-swu-muted">System</span>
              <span>{field.starSystem.name}</span>
            </>
          )}
          {field.effects.length > 0 && (
            <>
              <span className="text-swu-muted">Effekte</span>
              <span>{field.effects.join(', ')}</span>
            </>
          )}
          <span className="text-swu-muted">Energie</span>
          <span>
            {scan.energyCost} EPS verbraucht · {scan.energy} verbleibend
          </span>
        </div>
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="border border-swu-border bg-black/30 px-2 py-1 text-left font-bold text-swu-primary">
            Schiffe am Feld
          </caption>
          <tbody>
            {scan.ships.length === 0 ? (
              <tr className="border border-swu-border">
                <td className="px-2 py-1 text-swu-muted">Keine Schiffe erfasst</td>
              </tr>
            ) : (
              scan.ships.map((ship) => (
                <tr key={ship.id} className="border border-swu-border">
                  <td className="px-2 py-1"><ShipName name={ship.name} /></td>
                  <td className="px-2 py-1">{ship.kind === 'STATION' ? 'Station' : 'Schiff'}</td>
                  <td className="px-2 py-1">{ship.isOwn ? 'eigen' : (ship.ownerName ?? '?')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {scan.signatures.length > 0 && (
          <table className="mt-3 w-full border-collapse text-left">
            <caption className="border border-swu-border bg-black/30 px-2 py-1 text-left font-bold text-swu-primary">
              Signaturen
            </caption>
            <tbody>
              {scan.signatures.map((signature) => (
                <tr key={signature.id} className="border border-swu-border">
                  <td className="px-2 py-1">{signature.shipClassName ?? '?'}</td>
                  <td className="px-2 py-1"><ShipName name={signature.spacecraftName ?? '?'} /></td>
                  <td className="px-2 py-1">
                    {signature.toDirection
                      ? `nach ${DIRECTIONS[signature.toDirection]}`
                      : signature.fromDirection
                        ? `aus ${DIRECTIONS[signature.fromDirection]}`
                        : '?'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(scan.fadedSignatures.uncloaked > 0 || scan.fadedSignatures.cloaked > 0) && (
          <p className="mt-2 text-swu-muted">
            Verblasste Signaturen: {scan.fadedSignatures.uncloaked} ungetarnt, {scan.fadedSignatures.cloaked} getarnt
          </p>
        )}
        {systemError && <p className="mt-3 text-red-300">{systemError}</p>}
        {systemScan && (
          <section aria-label="Systemsensorscan" className="mt-3">
            <h4 className="mb-2 font-bold text-swu-primary">System {systemScan.systemName}</h4>
            <LssMap localMap={systemMapOf(systemScan)} navTarget={null} onFieldClick={() => undefined} />
            <table className="mt-3 w-full border-collapse text-left">
              <caption className="border border-swu-border bg-black/30 px-2 py-1 text-left font-bold text-swu-primary">
                Schiffe im System
              </caption>
              <tbody>
                {systemScan.ships.length === 0 ? (
                  <tr className="border border-swu-border">
                    <td className="px-2 py-1 text-swu-muted">Keine Schiffe erfasst</td>
                  </tr>
                ) : (
                  systemScan.ships.map((ship) => (
                    <tr key={ship.id} className="border border-swu-border">
                      <td className="px-2 py-1"><ShipName name={ship.name} /></td>
                      <td className="px-2 py-1">{ship.kind === 'STATION' ? 'Station' : 'Schiff'}</td>
                      <td className="px-2 py-1">{ship.isOwn ? 'eigen' : (ship.ownerName ?? '?')}</td>
                      <td className="px-2 py-1">{`${ship.x}|${ship.y}`}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        )}
      </section>
    </div>
  );
}
