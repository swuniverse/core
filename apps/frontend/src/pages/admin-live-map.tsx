import { useEffect, useMemo, useRef, useState } from 'react';
import type { AdminLiveMapDto, StarmapGalaxyFieldDto, StarmapLayerDto } from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { LiveMapCanvas, type LiveMapCursor } from '../components/admin-live-map/LiveMapCanvas';
import { LiveMapSidebar } from '../components/admin-live-map/LiveMapSidebar';
import {
  DEFAULT_VIEW,
  LIVE_MAP_REFRESH_MS,
  SIGNATURE_DEFAULT_AGE_S,
  SIGNATURE_DEFAULT_LIMIT,
  SIGNATURE_MAX_LIMIT,
  buildIndex,
  formatClock,
  formatDuration,
  requestSignatureAge,
  type LiveMapFilter,
  type SignatureColorMode,
} from '../lib/admin-live-map';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';

/** STU `getLiveDataRequestStatus`. */
type RequestState =
  | { kind: 'idle' }
  | { kind: 'running'; since: number; queued: boolean }
  | { kind: 'ok' | 'veraltet' | 'Fehler'; at: number; ms: number };

/** STU admin live map: every contact, trace and anomaly of a layer, refreshed every 4 s. */
export function AdminLiveMapPage() {
  const [layers, setLayers] = useState<StarmapLayerDto[]>([]);
  const [layerId, setLayerId] = useState<number | null>(null);
  const [fields, setFields] = useState<StarmapGalaxyFieldDto[]>([]);
  const [baseVersion, setBaseVersion] = useState(0);
  const [data, setData] = useState<AdminLiveMapDto | null>(null);
  const [request, setRequest] = useState<RequestState>({ kind: 'idle' });
  const [view, setView] = useState(DEFAULT_VIEW);
  const [colorMode, setColorMode] = useState<SignatureColorMode>('age');
  const [filter, setFilter] = useState<LiveMapFilter>({
    maxSignatureAge: SIGNATURE_DEFAULT_AGE_S,
    signatureSince: 0,
    contactMovementSince: 0,
    userIds: new Set(),
    allianceIds: new Set(),
  });
  const [limitInput, setLimitInput] = useState(String(SIGNATURE_DEFAULT_LIMIT));
  const [signatureLimit, setSignatureLimit] = useState(SIGNATURE_DEFAULT_LIMIT);
  const [selectedShipId, setSelectedShipId] = useState<number | null>(null);
  const [selectedField, setSelectedField] = useState<{ cx: number; cy: number } | null>(null);
  const [follow, setFollow] = useState(false);
  const [cursor, setCursor] = useState<LiveMapCursor | null>(null);
  const [centerRequest, setCenterRequest] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const layer = layers.find((l) => l.id === layerId) ?? null;

  useEffect(() => {
    api
      .get<StarmapLayerDto[]>('/starmap/layers')
      .then((list) => {
        setLayers(list);
        setLayerId((current) => current ?? (list.find((l) => l.isDefault) ?? list[0])?.id ?? null);
      })
      .catch((err: unknown) => setError(getErrorMessage(err, 'Ebenen konnten nicht geladen werden')));
  }, []);

  useEffect(() => {
    if (layerId === null) return;
    let current = true;
    setFields([]);
    api
      .get<StarmapGalaxyFieldDto[]>(`/starmap/layers/${layerId}/fields`)
      .then((list) => current && setFields(list))
      .catch((err: unknown) => current && setError(getErrorMessage(err, 'Felder konnten nicht geladen werden')));
    return () => {
      current = false;
    };
  }, [layerId, baseVersion]);

  // Read at request time: a larger slider value or older threshold widens the next request.
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const reloadRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (layerId === null) return;
    let alive = true;
    let inFlight = false;
    let queued = false;
    let appliedAt = 0;
    // STU `loadLiveData`: one request at a time, a reload asked for meanwhile runs right after.
    const load = async () => {
      if (!alive) return;
      if (inFlight) {
        queued = true;
        setRequest((current) => (current.kind === 'running' ? { ...current, queued: true } : current));
        return;
      }
      inFlight = true;
      queued = false;
      const started = performance.now();
      setRequest({ kind: 'running', since: Date.now(), queued: false });
      const params = new URLSearchParams({
        maxSignatureAge: String(requestSignatureAge(filterRef.current, Date.now())),
        signatureLimit: String(signatureLimit),
      });
      if (selectedShipId !== null) params.set('shipId', String(selectedShipId));
      try {
        const next = await api.get<AdminLiveMapDto>(`/starmap/admin/layers/${layerId}/live-map?${params}`);
        if (!alive) return;
        const ms = performance.now() - started;
        if (next.generatedAt < appliedAt) {
          setRequest({ kind: 'veraltet', at: Date.now(), ms });
        } else {
          appliedAt = next.generatedAt;
          setData(next);
          setRequest({ kind: 'ok', at: Date.now(), ms });
        }
      } catch {
        if (alive) setRequest({ kind: 'Fehler', at: Date.now(), ms: performance.now() - started });
      } finally {
        inFlight = false;
        if (alive && queued && !document.hidden) void load();
      }
    };
    reloadRef.current = () => void load();
    const poll = () => {
      if (!document.hidden) void load();
    };
    void load();
    const timer = window.setInterval(poll, LIVE_MAP_REFRESH_MS);
    document.addEventListener('visibilitychange', poll);
    return () => {
      alive = false;
      reloadRef.current = () => undefined;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [layerId, signatureLimit, selectedShipId]);

  // Slider and "ab jetzt" buttons reload at once, like STU's change handlers.
  const reloadTriggers = [filter.maxSignatureAge, filter.signatureSince, filter.contactMovementSince];
  const firstTrigger = useRef(true);
  useEffect(() => {
    if (firstTrigger.current) {
      firstTrigger.current = false;
      return;
    }
    const timer = window.setTimeout(() => reloadRef.current(), 300);
    return () => window.clearTimeout(timer);
  }, reloadTriggers);

  const index = useMemo(() => (data ? buildIndex(data, filter, data.generatedAt) : null), [data, filter]);

  // Drop a selection whose ship is gone from contacts and traces (STU `pruneSelection`).
  useEffect(() => {
    if (!data || selectedShipId === null) return;
    const known =
      data.spacecraft.some((s) => s.id === selectedShipId) ||
      data.flightSignatures.some((s) => s.spacecraftId === selectedShipId) ||
      data.selectedShipSignatures.length > 0;
    if (!known) setSelectedShipId(null);
  }, [data, selectedShipId]);

  const status = [
    cursor ? `X ${cursor.cx} | Y ${cursor.cy}` : null,
    cursor ? `Zoom ${Math.round(cursor.zoom * 100)}%` : null,
    `Kontakte ${index?.contactCount ?? 0}`,
    `Anomalien ${data?.anomalies.length ?? 0}`,
    `Spuren ${index?.signatureCount ?? 0} sichtbar / ${data?.flightSignatures.length ?? 0} geladen${
      data && data.flightSignatures.length >= data.signatureLimit ? ` (Limit ${data.signatureLimit} erreicht)` : ''
    } auf ${index?.signatureFields ?? 0} Feldern`,
    `Refresh ${LIVE_MAP_REFRESH_MS / 1000}s`,
    request.kind === 'idle'
      ? 'Request ausstehend'
      : request.kind === 'running'
        ? `Request läuft seit ${formatClock(request.since)}${request.queued ? ', nächster wartet' : ''}`
        : `Request ${request.kind} ${formatClock(request.at)} (${formatDuration(request.ms)})`,
  ]
    .filter(Boolean)
    .join(' | ');

  return (
    <div className="flex h-[calc(100svh-60px)] flex-col gap-2 p-2 max-md:h-auto">
      <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Livekarte' }]} />
      <div className="flex flex-wrap items-center gap-2 rounded border border-swu-border bg-black/40 px-2 py-1.5 text-[11px]">
        <select
          aria-label="Ebene"
          value={layerId ?? ''}
          onChange={(e) => {
            setLayerId(Number(e.target.value));
            setData(null);
            setSelectedShipId(null);
            setSelectedField(null);
          }}
          className="rounded border border-swu-border bg-black/60 px-1 py-0.5 text-swu-accent"
        >
          {layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setBaseVersion((v) => v + 1)}
          className="rounded border border-swu-border bg-black/40 px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10"
        >
          Basisgrafik neu laden
        </button>
        <span role="status" className="ml-auto text-right text-swu-text">
          {status}
        </span>
      </div>
      {error && (
        <div className="rounded border border-swu-danger/40 bg-swu-danger/10 px-3 py-2 text-xs text-red-300">{error}</div>
      )}
      <div className="flex min-h-0 flex-1 gap-2 max-md:flex-col">
        {layer ? (
          <LiveMapCanvas
            layer={layer}
            fields={fields}
            baseVersion={baseVersion}
            data={data}
            index={index}
            view={view}
            colorMode={colorMode}
            maxSignatureAge={filter.maxSignatureAge}
            filter={filter}
            centerRequest={centerRequest}
            selectedShipId={selectedShipId}
            selectedField={selectedField}
            follow={follow}
            onSelectField={(cx, cy) => setSelectedField({ cx, cy })}
            onCursor={setCursor}
          />
        ) : (
          <div className="flex-1 p-4 text-swu-muted">Lade Ebenen…</div>
        )}
        <LiveMapSidebar
          data={data}
          index={index}
          fields={fields}
          view={view}
          onView={setView}
          filter={filter}
          onFilter={setFilter}
          colorMode={colorMode}
          onColorMode={setColorMode}
          limitInput={limitInput}
          onLimitInput={setLimitInput}
          onApplyLimit={() => {
            const value = Math.trunc(Number(limitInput));
            const next = Number.isFinite(value) ? Math.min(SIGNATURE_MAX_LIMIT, Math.max(1, value)) : SIGNATURE_DEFAULT_LIMIT;
            setLimitInput(String(next));
            setSignatureLimit(next);
          }}
          follow={follow}
          onFollow={setFollow}
          selectedShipId={selectedShipId}
          selectedField={selectedField}
          onSelectShip={(id) => {
            setSelectedShipId(id);
            setCenterRequest((n) => n + 1);
          }}
          onClearSelection={() => {
            setSelectedShipId(null);
            setSelectedField(null);
          }}
        />
      </div>
    </div>
  );
}
