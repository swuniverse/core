import { useFrontAccess } from '../components/starmap/FrontAccess';
import { frontLayout } from '../components/starmap/front-borders';
import { CivilWarOverlay, useCivilWarFront } from '../components/starmap/CivilWarOverlay';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  WsEventType,
  type StarmapGalaxyFieldDto,
  type StarmapLayerDto,
  type StarmapSystemGridDto,
  type StarmapSystemListItemDto,
  type StarmapContactsDto,
  type StarmapInfluenceAreaDto,
} from '@swuniverse/shared';
import { api } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { useSocket } from '../hooks/use-socket';
import { StarmapCanvas, type StarmapCanvasHandle } from '../components/starmap/StarmapCanvas';
import {
  StarmapControlPanel,
  type StarmapOverlays,
} from '../components/starmap/StarmapControlPanel';
import {
  StarmapShipOverlay,
  bundleStarmapContacts,
  type StarmapOpenSystemGrid,
} from '../components/starmap/StarmapShipOverlay';
import { StarmapContactPanel } from '../components/starmap/StarmapContactPanel';
import { canLoadInlineSystem } from '../lib/starmap-render';

type Layer = Pick<
  StarmapLayerDto,
  'id' | 'name' | 'width' | 'height' | 'sectorSize'
>;
type GalaxyField = StarmapGalaxyFieldDto;
type StarSystem = StarmapSystemListItemDto;
type SystemGrid = StarmapSystemGridDto;

/** Ship contacts are refreshed in this interval while the page is visible. */
const CONTACT_REFRESH_MS = 30_000;
const OVERLAY_STORAGE_KEY = 'swu-starmap-overlays';

const DEFAULT_OVERLAYS: StarmapOverlays = {
  territory: false,
  front: false,
  impassable: false,
  fieldEffects: false,
  sensorCoverage: false,
};

function loadOverlays(): StarmapOverlays {
  try {
    return { ...DEFAULT_OVERLAYS, ...JSON.parse(localStorage.getItem(OVERLAY_STORAGE_KEY) ?? '{}') };
  } catch {
    return DEFAULT_OVERLAYS;
  }
}

type StarmapUrlTarget = {
  layerId: number;
  x: number;
  y: number;
};

function parseStarmapUrlTarget(searchParams: URLSearchParams): StarmapUrlTarget | null {
  const layerId = Number(searchParams.get('layer'));
  const x = Number(searchParams.get('x'));
  const y = Number(searchParams.get('y'));
  return [layerId, x, y].every(Number.isSafeInteger) && layerId > 0 && x > 0 && y > 0
    ? { layerId, x, y }
    : null;
}

export function StarmapPage() {
  const [searchParams] = useSearchParams();
  const urlTarget = parseStarmapUrlTarget(searchParams);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [selectedLayer, setSelectedLayer] = useState<Layer | null>(null);
  const [fields, setFields] = useState<GalaxyField[]>([]);
  const [selectedSystem, setSelectedSystem] = useState<StarSystem | null>(null);
  const [systemGrids, setSystemGrids] = useState<Map<number, SystemGrid>>(() => new Map());
  const [openedSystemIds, setOpenedSystemIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedField, setSelectedField] = useState<GalaxyField | null>(null);
  const [selectedSector, setSelectedSector] = useState<{ x: number; y: number } | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [contacts, setContacts] = useState<StarmapContactsDto | null>(null);
  const [showShips, setShowShips] = useState(true);
  const [showAllianceShips, setShowAllianceShips] = useState(true);
  const [showPartnerShips, setShowPartnerShips] = useState(true);
  const [overlays, setOverlays] = useState<StarmapOverlays>(() => {
    const saved = loadOverlays();
    return searchParams.get('front') === '1' ? { ...saved, front: true } : saved;
  });
  const [influence, setInfluence] = useState<StarmapInfluenceAreaDto[]>([]);
  const [selectedContactKey, setSelectedContactKey] = useState<string | null>(null);
  const [inlineSystemsVisible, setInlineSystemsVisible] = useState(false);
  const contactLayerIdRef = useRef<number | null>(null);
  const canvasRef = useRef<StarmapCanvasHandle>(null);
  const systemGridsRef = useRef<Map<number, SystemGrid>>(new Map());
  const openingSystemsRef = useRef<Map<number, Promise<SystemGrid>>>(new Map());
  const openedSystemIdsRef = useRef<number[]>([]);

  const loadVersion = useRef(0);
  const [loadError, setLoadError] = useState<{ message: string; retry: () => void } | null>(null);

  const loadFields = useCallback(async (layer: Layer, version: number, target?: StarmapUrlTarget | null) => {
    const path = `/starmap/layers/${layer.id}/fields`;
    const loadGraphics = async () => {
      if (version !== loadVersion.current) return;
      setLoadError(null);
      try {
        const fullFields = await api.get<GalaxyField[]>(path);
        if (version !== loadVersion.current) return;
        const textures = new Map(fullFields.filter((field) => field.nebulaTexture).map((field) => [field.id, field]));
        if (textures.size === 0) return;
        setFields((current) => current.map((field) => {
          const full = textures.get(field.id);
          return full?.nebulaTexture && full.fieldTypeId === field.fieldTypeId
            ? { ...field, nebulaTexture: full.nebulaTexture }
            : field;
        }));
      } catch {
        if (version === loadVersion.current) {
          setLoadError({ message: 'Kartengrafiken konnten nicht geladen werden.', retry: () => void loadGraphics() });
        }
      }
    };
    setLoadError(null);
    try {
      const loaded = await api.get<GalaxyField[]>(`${path}?includeNebulaTextures=false`);
      if (version !== loadVersion.current) return;
      setFields(loaded);
      if (target?.layerId === layer.id) {
        const field = loaded.find(({ cx, cy }) => cx === target.x && cy === target.y) ?? null;
        setSelectedField(field);
        setSelectedSystem(field?.starSystem ?? null);
      }
      setLoading(false);
      void loadGraphics();
    } catch {
      if (version !== loadVersion.current) return;
      setLoading(false);
      setLoadError({ message: 'Kartendaten konnten nicht geladen werden.', retry: () => void loadFields(layer, version, target) });
    }
  }, []);

  useEffect(() => {
    const version = ++loadVersion.current;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await api.get<Layer[]>('/starmap/layers');
        if (version !== loadVersion.current) return;
        setLayers(data);
        const layer = data.find((entry) => entry.id === urlTarget?.layerId) ?? data[0];
        setSelectedLayer(layer ?? null);
        setFields([]);
        setSelectedField(null);
        setSelectedSystem(null);
        if (layer) await loadFields(layer, version, urlTarget);
        else setLoading(false);
      } catch {
        if (version !== loadVersion.current) return;
        setLoading(false);
        setLoadError({ message: 'Kartenebenen konnten nicht geladen werden.', retry: () => void load() });
      }
    };
    void load();
    return () => { loadVersion.current++; };
  }, [loadFields, urlTarget?.layerId, urlTarget?.x, urlTarget?.y]);

  async function selectLayer(layer: Layer) {
    setSelectedLayer(layer);
    setSelectedSystem(null);
    setSelectedField(null);
    setSelectedSector(null);
    setFields([]);
    systemGridsRef.current = new Map();
    openingSystemsRef.current.clear();
    setSystemGrids(new Map());
    openedSystemIdsRef.current = [];
    setOpenedSystemIds([]);
    setLoading(true);
    await loadFields(layer, ++loadVersion.current);
  }

  const selectedLayerId = selectedLayer?.id ?? null;

  const unlocked = useFrontAccess();
  const showFront = unlocked && overlays.front;
  const front = useCivilWarFront(showFront ? selectedLayerId : null);
  const { targets: frontTargets, cells: frontCells } = useMemo(
    () => frontLayout(fields, front.targets),
    [fields, front.targets],
  );

  const loadContacts = useCallback(async () => {
    const layerId = contactLayerIdRef.current;
    if (layerId === null) return;
    try {
      const loaded = await api.get<StarmapContactsDto>(
        `/spacecraft/starmap-contacts?layerId=${layerId}`,
      );
      // Ignore answers for a layer that is no longer displayed.
      if (contactLayerIdRef.current === layerId) setContacts(loaded);
    } catch {
      // Keep the last known contacts; the next refresh retries.
    }
  }, []);

  useEffect(() => {
    contactLayerIdRef.current = selectedLayerId;
    setContacts(null);
    setSelectedContactKey(null);
    if (selectedLayerId === null) return undefined;
    void loadContacts();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadContacts();
    }, CONTACT_REFRESH_MS);
    return () => window.clearInterval(interval);
  }, [loadContacts, selectedLayerId]);

  useSocket(WsEventType.SPACECRAFT_VISIBILITY_CHANGED, () => void loadContacts());
  useSocket(WsEventType.SHIP_MOVED, () => void loadContacts());
  useSocket(WsEventType.SPACECRAFT_EVENT, () => void loadContacts());

  const loadInfluence = useCallback(async () => {
    if (!selectedLayer || !overlays.territory) {
      setInfluence([]);
      return;
    }
    const sectorColumns = Math.ceil(selectedLayer.width / selectedLayer.sectorSize);
    const sectorRows = Math.ceil(selectedLayer.height / selectedLayer.sectorSize);
    const sectors = Array.from(
      { length: sectorColumns * sectorRows },
      (_, index) => ({ x: index % sectorColumns, y: Math.floor(index / sectorColumns) }),
    );
    const loaded = await Promise.all(
      sectors.map(({ x, y }) =>
        api.get<StarmapInfluenceAreaDto[]>(
          `/starmap/layers/${selectedLayer.id}/influence/${x}/${y}`,
        ),
      ),
    );
    setInfluence(loaded.flat());
  }, [overlays.territory, selectedLayer]);

  useEffect(() => {
    void loadInfluence();
  }, [loadInfluence]);

  // While the zoom shows the system grids, ships in an opened system sit at
  // their system position; otherwise they stay bundled at the system cell.
  const openSystemGrids = useMemo(() => {
    const open = new Map<number, StarmapOpenSystemGrid>();
    if (!inlineSystemsVisible) return open;
    for (const systemId of openedSystemIds) {
      const grid = systemGrids.get(systemId);
      const anchor = fields.find((field) => field.starSystem?.id === systemId)?.starSystem;
      if (grid && anchor) open.set(systemId, { grid, anchor });
    }
    return open;
  }, [fields, inlineSystemsVisible, openedSystemIds, systemGrids]);
  const contactBundles = useMemo(
    () =>
      bundleStarmapContacts(
        (contacts?.contacts ?? []).filter(
          (contact) =>
            (contact.reason !== 'ALLIANCE' || showAllianceShips) &&
            (contact.reason !== 'SHARED_LIVE_POSITION' || showPartnerShips),
        ),
        openSystemGrids,
      ),
    [contacts, openSystemGrids, showAllianceShips, showPartnerShips],
  );
  const isAllianceMember = contacts?.viewerAlliance != null;
  const selectedContactBundle =
    contactBundles.find((bundle) => bundle.key === selectedContactKey) ?? null;
  const systemName = useCallback(
    (systemId: number) =>
      fields.find((field) => field.starSystem?.id === systemId)?.starSystem?.name ?? null,
    [fields],
  );

  function selectSystem(system: StarSystem) {
    setSelectedSystem(system);
  }

  const markSystemOpened = useCallback((systemId: number) => {
    if (openedSystemIdsRef.current.includes(systemId)) return;
    const openedIds = [...openedSystemIdsRef.current, systemId];
    openedSystemIdsRef.current = openedIds;
    setOpenedSystemIds(openedIds);
  }, []);

  const openSystem = useCallback(async (
    system: StarSystem,
    options?: { select?: boolean },
  ): Promise<SystemGrid | null> => {
    if (!canLoadInlineSystem(system)) return null;
    if (options?.select !== false) setSelectedSystem(system);
    const cached = systemGridsRef.current.get(system.id);
    if (cached) {
      // Alle Systeme werden bereits im Hintergrund vorab geladen (siehe
      // useEffect unten) - ohne dieses markSystemOpened() blieb ein Klick auf
      // "Systemfelder laden" wirkungslos, sobald die Grid-Daten schon im
      // Cache lagen: renderInlineSystems() rendert nur, was in
      // openedSystemIds steht, das wurde hier aber nie gesetzt.
      markSystemOpened(system.id);
      return cached;
    }
    const pending = openingSystemsRef.current.get(system.id);
    if (pending) return pending;
    const request = api.get<SystemGrid>(`/starmap/systems/${system.id}/grid`);
    openingSystemsRef.current.set(system.id, request);
    try {
      const grid = await request;
      const grids = new Map(systemGridsRef.current).set(system.id, grid);
      systemGridsRef.current = grids;
      setSystemGrids(grids);
      markSystemOpened(system.id);
      return grid;
    } catch {
      // Not explored/cartographed: the system cannot be entered.
      return null;
    } finally {
      openingSystemsRef.current.delete(system.id);
    }
  }, [markSystemOpened]);

  async function refreshData() {
    if (showFront) front.refresh();
    if (!selectedLayer) return;
    await Promise.all([
      loadFields(selectedLayer, ++loadVersion.current),
      loadContacts(),
      loadInfluence(),
    ]);
  }

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-swu-primary" style={{ fontFamily: 'var(--font-swu-display)' }}>Starmap</h1>
        <p className="mt-4 text-swu-muted">Lade Karte...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col p-4 gap-3 max-lg:px-0 lg:h-[calc(100svh-60px)]">
      <div className="shrink-0">
        <PageHeader segments={[{ label: 'Karte' }]} />
      </div>
      {/* Header toolbar */}
      <div className="flex items-center gap-2 shrink-0" data-tutorial="map-layer">
        {layers.length > 1 ? (
          <select
            aria-label="Kartenebene"
            className="bg-swu-bg border border-swu-border text-swu-primary text-xs rounded px-2 py-1"
            value={selectedLayer?.id ?? ''}
            onChange={(e) => {
              const layer = layers.find((l) => l.id === Number(e.target.value));
              if (layer) void selectLayer(layer);
            }}
          >
            {layers.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        ) : selectedLayer ? (
          <span className="text-xs text-swu-muted border border-swu-border rounded px-2 py-1">{selectedLayer.name}</span>
        ) : null}
        <button
          className="text-xs text-swu-primary border border-swu-border rounded px-2 py-1 hover:bg-swu-accent/10"
          onClick={() => void refreshData()}
        >
          Aktualisieren
        </button>
        <button
          className="text-xs text-swu-primary border border-swu-border rounded px-2 py-1 hover:bg-swu-accent/10"
          onClick={() => canvasRef.current?.fitView(fields)}
        >
          Einpassen
        </button>
      </div>

      {loadError && (
        <div role="alert" className="shrink-0 text-sm text-swu-negative">
          {loadError.message}{' '}
          <button type="button" className="underline" onClick={loadError.retry}>Erneut versuchen</button>
        </div>
      )}
      {/* Main */}
      <div className="flex flex-1 min-h-0 gap-3 max-lg:flex-col">
        <div className="flex-1 min-w-0 max-lg:h-[65svh] max-lg:flex-none">
          {selectedLayer && (
            <StarmapCanvas
              ref={canvasRef}
              layer={selectedLayer}
              fields={fields}
              selectedSystem={selectedSystem}
              openedSystemIds={openedSystemIds}
              systemGrids={systemGrids}
              onSelectSystem={selectSystem}
              onOpenSystem={openSystem}
              onFieldClick={setSelectedField}
              selectedField={selectedField}
              focusField={urlTarget?.layerId === selectedLayer.id ? { cx: urlTarget.x, cy: urlTarget.y } : null}
              selectedSector={selectedSector}
              showGrid={showGrid}
              showTerritory={overlays.territory}
              influence={influence}
              contacts={contacts?.contacts ?? []}
              showImpassable={overlays.impassable}
              showFieldEffects={overlays.fieldEffects}
              showSensorCoverage={overlays.sensorCoverage}
              onInlineSystemsVisibleChange={setInlineSystemsVisible}
              worldOverlay={
                <>
                {showFront && !inlineSystemsVisible && <CivilWarOverlay targets={frontTargets} cells={frontCells} />}
                {showShips ? (
                  <StarmapShipOverlay
                    bundles={contactBundles}
                    selectedKey={selectedContactKey}
                    onSelect={(bundle) => setSelectedContactKey(bundle.key)}
                  />
                ) : null}
                </>
              }
            />
          )}
        </div>

        {/* Side panel */}
        <aside className="w-64 shrink-0 space-y-3 lg:overflow-y-auto max-lg:w-full">
          {selectedLayer && (
            <StarmapControlPanel
              layer={selectedLayer}
              showGrid={showGrid}
              onToggleGrid={setShowGrid}
              showShips={showShips}
              onToggleShips={(value) => {
                setShowShips(value);
                if (!value) setSelectedContactKey(null);
              }}
              frontTarget={frontTargets.find(target => target.systemId === selectedField?.starSystemId)}
              overlays={overlays}
              onToggleOverlay={(overlay, value) => {
                setOverlays((current) => {
                  const next = { ...current, [overlay]: value };
                  localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(next));
                  return next;
                });
              }}
              // Alliance and partner ships only exist for alliance members.
              allianceShips={
                isAllianceMember ? { visible: showAllianceShips, onToggle: setShowAllianceShips } : undefined
              }
              partnerShips={
                isAllianceMember ? { visible: showPartnerShips, onToggle: setShowPartnerShips } : undefined
              }
              selectedSector={selectedSector}
              onSelectSector={setSelectedSector}
              onZoomIn={() => canvasRef.current?.zoomIn()}
              onZoomOut={() => canvasRef.current?.zoomOut()}
              selectedField={selectedField}
              selectedSystem={selectedSystem}
              onOpenSystem={() => selectedSystem && void openSystem(selectedSystem)}
            />
          )}
          {showFront && (
            <section aria-label="Frontlegende" className="space-y-1 rounded-lg border border-swu-border bg-swu-surface p-3 text-xs">
              <h4 className="font-bold text-swu-primary">Militärische Kontrolle</h4>
              {front.failed ? <button className="underline" onClick={front.refresh}>Front erneut laden</button>
                : front.loading ? <p>Front wird geladen …</p>
                : !frontTargets.length ? <p>Keine bekannten Frontsysteme auf dieser Ebene.</p>
                : <>
                  <p className="text-red-400">▲ Allianz · △ Einfluss</p>
                  <p className="text-amber-400">◆ Umkämpft</p>
                  <p className="text-blue-400">▼ Imperium · ▽ Einfluss</p>
                  <p>Durchgezogener Rand: Kontrolle ab ±61.</p>
                  <p>Gestrichelter Rand: Einfluss ab ±21.</p>
                  <p className="text-swu-muted">Wähle ein markiertes System für Details.</p>
                </>}
            </section>
          )}
          {showShips && selectedContactBundle && (
            <StarmapContactPanel
              bundle={selectedContactBundle}
              systemName={systemName}
              onClose={() => setSelectedContactKey(null)}
            />
          )}
          <section data-tutorial="map-legend" className="rounded-lg border border-swu-border bg-swu-surface p-3">
            <h4 className="mb-2 text-xs font-bold text-swu-muted">Legende</h4>
            <ul className="space-y-1 text-xs text-swu-muted">
              <li><span aria-hidden="true" className="mr-2 text-swu-primary">✦</span>Sternensystem</li>
              <li><span aria-hidden="true" className="mr-2 text-swu-primary">◆</span>Schiff</li>
              <li><span aria-hidden="true" className="mr-2 text-amber-500">●</span>Handelsposten</li>
            </ul>
          </section>

        </aside>
      </div>

      {layers.length === 0 && <p className="text-swu-muted">Galaxy not seeded.</p>}
    </div>
  );
}
