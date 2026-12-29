import './holo-map.css';
import { MapFavorites } from './MapFavorites';
import { MapStrategy, modes, type Mode } from './MapStrategy';
import { useFrontAccess } from './FrontAccess';
import { frontLayout } from './front-borders';
import { CivilWarOverlay, useCivilWarFront } from './CivilWarOverlay';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WsEventType,
  type StarmapGalaxyFieldDto,
  type StarmapTextureDto,
  type StarmapLayerDto,
  type StarmapSystemGridDto,
  type StarmapSystemListItemDto,
  type StarmapContactsDto,
  type StarmapInfluenceAreaDto,
} from '@swuniverse/shared';
import { api } from '../../services/api';
import { useSocket } from '../../hooks/use-socket';
import { StarmapCanvas, type StarmapCanvasHandle } from './StarmapCanvas';
import {
  StarmapControlPanel,
  type StarmapOverlays,
} from './StarmapControlPanel';
import {
  StarmapShipOverlay,
  bundleStarmapContacts,
  type StarmapOpenSystemGrid,
} from './StarmapShipOverlay';
import { StarmapContactPanel } from './StarmapContactPanel';
import { canLoadInlineSystem } from '../../lib/starmap-render';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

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

export type StarmapTarget = {
  layerId: number;
  x: number;
  y: number;
};

/**
 * The player's star map, used by the map page and by the dialog aboard a ship.
 * `target` is the field it opens on.
 */
export function StarmapView({
  target: urlTarget = null,
  openFront = false,
}: {
  target?: StarmapTarget | null;
  openFront?: boolean;
}) {
  const [panel, setPanel] = useState(() => !!urlTarget || !window.matchMedia?.('(max-width: 1023px)').matches);
  const panelButton = useRef<HTMLButtonElement>(null);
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
  const [manualShips, setShowShips] = useState(true);
  const [mode, setMode] = useState<Mode>('Eigene Filter');
  const showShips = mode === 'Eigene Filter' ? manualShips : ['Standard', 'Militär', 'Navigation'].includes(mode);
  const [showAllianceShips, setShowAllianceShips] = useState(true);
  const [showPartnerShips, setShowPartnerShips] = useState(true);
  const [manual, setOverlays] = useState<StarmapOverlays>(() => {
    const saved = loadOverlays();
    return openFront ? { ...saved, front: true } : saved;
  });
  const unlocked = useFrontAccess();
  const overlays = mode === 'Eigene Filter' ? manual : {
    ...DEFAULT_OVERLAYS,
    territory: mode === 'Politik',
    front: mode === 'Militär' && unlocked,
    impassable: mode === 'Navigation',
    fieldEffects: mode === 'Navigation',
    sensorCoverage: mode === 'Erkundung' || mode === 'Militär',
  };
  const [influence, setInfluence] = useState<StarmapInfluenceAreaDto[]>([]);
  const [selectedContactKey, setSelectedContactKey] = useState<string | null>(null);
  const [inlineSystemsVisible, setInlineSystemsVisible] = useState(false);
  const contactLayerIdRef = useRef<number | null>(null);
  const canvasRef = useRef<StarmapCanvasHandle>(null);
  const systemGridsRef = useRef<Map<number, SystemGrid>>(new Map());
  const openingSystemsRef = useRef<Map<number, Promise<SystemGrid | null>>>(new Map());
  const openedSystemIdsRef = useRef<number[]>([]);

  const [revision, setRevision] = useState(0);
  const loadVersion = useRef(0);
  const [loadError, setLoadError] = useState<{ message: string; retry: () => void } | null>(null);

  const loadFields = useCallback(async (layer: Layer, version: number, target?: StarmapTarget | null) => {
    const path = `/starmap/layers/${layer.id}/fields`;
    const loadGraphics = async () => {
      if (version !== loadVersion.current) return;
      setLoadError(null);
      try {
        const fullFields = await api.get<StarmapTextureDto[]>(`/starmap/layers/${layer.id}/textures`);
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
          setLoadError({ message: t('Kartengrafiken konnten nicht geladen werden.'), retry: () => void loadGraphics() });
        }
      }
    };
    setLoadError(null);
    try {
      const loaded = await api.get<GalaxyField[]>(`${path}?includeNebulaTextures=false`);
      if (version !== loadVersion.current) return;
      systemGridsRef.current = new Map();
      openingSystemsRef.current.clear();
      setSystemGrids(new Map());
      openedSystemIdsRef.current = [];
      setOpenedSystemIds([]);
      setRevision(version);
      setFields(loaded);
      setSelectedField(current => current ? loaded.find(field => field.id === current.id) ?? null : null);
      setSelectedSystem(current => current ? loaded.find(field => field.starSystem?.id === current.id)?.starSystem ?? null : null);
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
      setLoadError({ message: t('Kartendaten konnten nicht geladen werden.'), retry: () => void loadFields(layer, version, target) });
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
        setLoadError({ message: t('Kartenebenen konnten nicht geladen werden.'), retry: () => void load() });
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
    setLoading(true);
    await loadFields(layer, ++loadVersion.current);
  }

  const selectedLayerId = selectedLayer?.id ?? null;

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

  const influenceVersion = useRef(0);
  const [influenceFailed, setInfluenceFailed] = useState(false);
  const loadInfluence = useCallback(async () => {
    const version = ++influenceVersion.current;
    setInfluenceFailed(false);
    if (!selectedLayerId || !overlays.territory) {
      setInfluence([]);
      return;
    }
    try {
      const loaded = await api.get<StarmapInfluenceAreaDto[]>(
        `/starmap/layers/${selectedLayerId}/influence`,
      );
      if (influenceVersion.current === version) setInfluence(loaded);
    } catch {
      if (influenceVersion.current === version) setInfluenceFailed(true);
    }
  }, [overlays.territory, selectedLayerId]);

  useEffect(() => { setInfluence([]); }, [selectedLayerId]);
  useLiveEffect(() => {
    void loadInfluence();
    return () => { influenceVersion.current++; };
  }, [loadInfluence]);

  // While the zoom shows the system grids, ships in an opened system sit at
  // their system position; otherwise they stay bundled at the system cell.
  const systemsById = useMemo(() => new Map(fields.flatMap(field =>
    field.starSystem ? [[field.starSystem.id, field.starSystem] as const] : []
  )), [fields]);
  const openSystemGrids = useMemo(() => {
    const open = new Map<number, StarmapOpenSystemGrid>();
    if (!inlineSystemsVisible) return open;
    for (const systemId of openedSystemIds) {
      const grid = systemGrids.get(systemId);
      const anchor = systemsById.get(systemId);
      if (grid && anchor) open.set(systemId, { grid, anchor });
    }
    return open;
  }, [systemsById, inlineSystemsVisible, openedSystemIds, systemGrids]);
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
      systemsById.get(systemId)?.name ?? null,
    [systemsById],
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
      markSystemOpened(system.id);
      return cached;
    }
    const pending = openingSystemsRef.current.get(system.id);
    if (pending) return pending;
    const request = api.get<SystemGrid>(`/starmap/systems/${system.id}/grid`).catch(() => null);
    openingSystemsRef.current.set(system.id, request);
    try {
      const grid = await request;
      if (!grid || openingSystemsRef.current.get(system.id) !== request) return null;
      const grids = new Map(systemGridsRef.current).set(system.id, grid);
      systemGridsRef.current = grids;
      setSystemGrids(grids);
      markSystemOpened(system.id);
      return grid;
    } finally {
      if (openingSystemsRef.current.get(system.id) === request) openingSystemsRef.current.delete(system.id);
    }
  }, [markSystemOpened]);

  const focusTarget = useRef<number | null>(null);
  const [unavailable, setUnavailable] = useState<number | null>(null);
  useEffect(() => {
    focusTarget.current = selectedSystem?.id ?? null;
    setUnavailable(null);
  }, [selectedSystem, revision]);

  async function focusSystem(system: StarSystem) {
    const canvas = canvasRef.current;
    const version = loadVersion.current;
    setUnavailable(null);
    const grid = await openSystem(system);
    if (!canvas || canvasRef.current !== canvas || version !== loadVersion.current || focusTarget.current !== system.id) return;
    if (grid) {
      canvas.centerAt(system.cx, system.cy, true);
      if (window.matchMedia?.('(max-width: 1023px)').matches) setPanel(false);
    } else {
      setUnavailable(system.id);
    }
  }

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
      <p className="text-swu-muted">{t('Sternkarte wird geladen …')}</p>
    );
  }

  return (
    <div className="swu-map flex min-h-0 min-w-0 flex-1 flex-col gap-2" onKeyDown={event => {
      if (event.key === 'Escape' && panel && !event.defaultPrevented) {
        event.stopPropagation();
        setPanel(false);
        panelButton.current?.focus();
      }
    }}>
      {/* Header toolbar */}
      <div className="flex flex-wrap items-center gap-2 shrink-0" data-tutorial="map-layer">
        {layers.length > 1 ? (
          <select
            aria-label={t('Kartenebene')}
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
        {selectedLayer && <MapFavorites layerId={selectedLayer.id} fields={fields} selected={selectedField}
          onChoose={field => {
            setSelectedField(field);
            setSelectedSystem(field.starSystem ?? null);
            setSelectedContactKey(null);
            setPanel(true);
            canvasRef.current?.centerAt(field.cx, field.cy);
          }} />}
        <select aria-label={t('Kartenmodus')} value={mode}
          className="rounded border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary"
          onChange={event => {
            setMode(event.target.value as Mode);
            setSelectedContactKey(null);
          }}>
          {modes.map(name => <option key={name} value={name}>{t(name)}</option>)}
        </select>
        <button
          className="text-xs text-swu-primary border border-swu-border rounded px-2 py-1 hover:bg-swu-accent/10"
          onClick={() => void refreshData()}
        >
          {t('Aktualisieren')}
        </button>
        <button
          className="text-xs text-swu-primary border border-swu-border rounded px-2 py-1 hover:bg-swu-accent/10"
          onClick={() => canvasRef.current?.fitView(fields)}
        >
          {t('Einpassen')}
        </button>
        <button ref={panelButton} aria-expanded={panel} onClick={() => setPanel(!panel)}
          className="ml-auto rounded border border-swu-border px-3 py-1 text-xs text-swu-primary aria-expanded:border-swu-accent aria-expanded:text-swu-accent">
          {t('Filter & Details')}
        </button>
      </div>

      {influenceFailed && <button className="text-xs text-swu-negative" onClick={loadInfluence}>
        {t('Territorium erneut laden')}
      </button>}
      {loadError && (
        <div role="alert" className="shrink-0 text-sm text-swu-negative">
          {loadError.message}{' '}
          <button type="button" className="underline" onClick={loadError.retry}>{t('Erneut versuchen')}</button>
        </div>
      )}
      {/* Main */}
      <div className="relative flex flex-1 min-h-0 gap-2 max-lg:flex-col max-lg:h-[clamp(34rem,calc(100svh-15rem),80svh)] max-lg:flex-none">
        <div className="relative flex-1 min-w-0 min-h-[280px]">
          {selectedLayer && (
            <StarmapCanvas
              ref={canvasRef}
              layer={selectedLayer}
              fields={fields}
              revision={revision}
              selectedSystem={selectedSystem}
              openedSystemIds={openedSystemIds}
              systemGrids={systemGrids}
              onSelectSystem={selectSystem}
              onOpenSystem={openSystem}
              onFieldClick={field => {
                setSelectedField(field);
                setSelectedSystem(field?.starSystem ?? null);
                setSelectedContactKey(null);
                if (field) setPanel(true);
              }}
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
                {!inlineSystemsVisible && (mode === 'Navigation' || mode === 'Wirtschaft') &&
                  <MapStrategy selectedId={selectedField?.starSystem?.id} key={selectedLayer.id} layerId={selectedLayer.id} mode={mode} fields={fields} revision={revision} />}
                {showFront && !inlineSystemsVisible && <CivilWarOverlay targets={frontTargets} cells={frontCells} />}
                {showShips ? (
                  <StarmapShipOverlay
                    bundles={contactBundles}
                    selectedKey={selectedContactKey}
                    onSelect={(bundle) => { setSelectedContactKey(bundle.key); setPanel(true); }}
                  />
                ) : null}
                </>
              }
            />
          )}
          <div className="absolute left-10 top-10 z-20 flex flex-col divide-y divide-swu-border overflow-hidden rounded-lg border border-swu-border bg-swu-bg/95 text-swu-primary shadow-lg">
            <button aria-label={t('Vergrößern')} onClick={() => canvasRef.current?.zoomIn()} className="size-10 text-lg hover:bg-swu-accent/20">+</button>
            <button aria-label={t('Verkleinern')} onClick={() => canvasRef.current?.zoomOut()} className="size-10 text-lg hover:bg-swu-accent/20">−</button>
          </div>
        </div>

        {/* Side panel */}
        <aside hidden={!panel} className="w-60 shrink-0 space-y-2 overflow-y-auto overscroll-contain max-lg:max-h-[30svh] max-lg:w-full">
          {unavailable && selectedSystem?.id === unavailable && (
            <p role="alert" className="text-xs text-swu-negative">{t('Systemfelder nicht verfügbar.')}</p>
          )}
          {showShips && selectedContactBundle && (
            <StarmapContactPanel
              bundle={selectedContactBundle}
              systemName={systemName}
              onClose={() => setSelectedContactKey(null)}
            />
          )}
          {selectedLayer && (
            <StarmapControlPanel
              layer={selectedLayer}
              showGrid={showGrid}
              onToggleGrid={setShowGrid}
              showShips={showShips}
              onToggleShips={(value) => {
                if (mode !== 'Eigene Filter') {
                  setMode('Eigene Filter');
                  setOverlays(overlays);
                }
                setShowShips(value);
                if (!value) setSelectedContactKey(null);
              }}
              frontTarget={frontTargets.find(target => target.systemId === selectedField?.starSystemId)}
              overlays={overlays}
              onToggleOverlay={(overlay, value) => {
                setMode('Eigene Filter');
                setShowShips(showShips);
                const next = { ...overlays, [overlay]: value };
                setOverlays(next);
                try { localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(next)); }
                catch { /* The current session can still use the filters. */ }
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
              selectedField={selectedField}
              selectedSystem={selectedSystem}
              onOpenSystem={() => selectedSystem && void focusSystem(selectedSystem)}
            />
          )}
          {showFront && (
            <section aria-label={t('Frontlegende')} className="space-y-1 rounded-lg border border-swu-border bg-swu-surface p-3 text-xs">
              <h4 className="font-bold text-swu-primary">{t('Militärische Kontrolle')}</h4>
              {front.failed ? <button className="underline" onClick={front.refresh}>{t('Front erneut laden')}</button>
                : front.loading ? <p>{t('Front wird geladen …')}</p>
                : !frontTargets.length ? <p>{t('Keine bekannten Frontsysteme auf dieser Ebene.')}</p>
                : <>
                  <p className="text-red-400">{t('▲ Allianz · △ Einfluss')}</p>
                  <p className="text-amber-400">{t('◆ Umkämpft')}</p>
                  <p className="text-blue-400">{t('▼ Imperium · ▽ Einfluss')}</p>
                  <p>{t('Durchgezogener Rand: Kontrolle ab ±61.')}</p>
                  <p>{t('Gestrichelter Rand: Einfluss ab ±21.')}</p>
                  <p className="text-swu-muted">{t('Wähle ein markiertes System für Details.')}</p>
                </>}
            </section>
          )}
          <section data-tutorial="map-legend" className="rounded-lg border border-swu-border bg-swu-surface p-3">
            <h4 className="mb-2 text-xs font-bold text-swu-muted">{t('Legende')}</h4>
            <ul className="space-y-1 text-xs text-swu-muted">
              <li><span aria-hidden="true" className="mr-2 text-swu-primary">✦</span>{t('Sternensystem')}</li>
              <li><span aria-hidden="true" className="mr-2 text-swu-primary">◆</span>{t('Schiff')}</li>
              <li><span aria-hidden="true" className="mr-2 text-amber-500">●</span>{t('Handelsposten')}</li>
            </ul>
          </section>

        </aside>
      </div>

      {layers.length === 0 && <p className="text-swu-muted">{t('Galaxy not seeded.')}</p>}
    </div>
  );
}
