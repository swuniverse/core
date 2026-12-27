import { useEffect, useMemo, useState } from 'react';
import { BbCodeText } from '../components/BbCodeText';
import { useNavigate } from 'react-router-dom';
import {
  Faction,
  getStuClassDescription,
  getStuClassLabel,
  isStarterPlanetClass,
  STU_CELESTIAL_CLASSES,
} from '@swuniverse/shared';
import type {
  OnboardingLayerSectorsDto,
  StarmapSectorDto,
  UserProfile,
} from '@swuniverse/shared';
import { api, ApiError } from '../services/api';
import { useAuthStore } from '../stores/auth.store';
import { PlanetImg } from '../components/PlanetImg';
import { t } from '../lib/i18n';

const FACTION_ZONE_LABELS: Record<string, string> = {
  get REBEL() { return t('Rebellen'); },
  get EMPIRE() { return t('Imperium'); },
  get NEUTRAL() { return t('Neutral'); },
  get CONTESTED() { return t('Umkämpft'); },
  get UNKNOWN() { return t('Unbekannt'); },
};

type UserWithOnboarding = UserProfile & {
  onboardingCompleted?: boolean;
};

interface FactionOption {
  id: number;
  key: Faction;
  name: string;
  colorPrimary: string;
  colorSecondary: string;
  homeZone: string | null;
  isSelectable: boolean;
  playerCount: number;
  playerLimit: number;
  hasFreePlayerSlots: boolean;
}

interface SelectionDto {
  id: number;
  factionId: number | null;
  selectedLayerId: number | null;
  selectedSectorX: number | null;
  selectedSectorY: number | null;
  selectedSystemId: number | null;
  selectedCelestialObjectId: number | null;
  status: 'STARTED' | 'COMPLETED';
  completedAt: string | null;
}

type SectorOverview = OnboardingLayerSectorsDto;
type SectorOption = StarmapSectorDto;

interface StarSystemDto {
  id: number;
  name: string;
  cx: number;
  cy: number;
}

interface CelestialObjectDto {
  id: number;
  name: string | null;
  posX: number;
  posY: number;
  classId: number | null;
  systemId: number;
  objectType?: number;
  isColonizable?: boolean;
  /** Nur SWU-Planeten: Zonen mit Biom C/E, auf denen gestartet werden darf. */
  starterZones?: Array<{
    zoneSlot: number;
    label: string;
    letter: string;
    primaryBiome: string | null;
    secondaryBiome: string | null;
  }>;
}

interface StarterColonyDto {
  id: number;
  name: string;
  locationLabel?: string;
  population: number;
  populationMax: number;
  energy: number;
  energyMax: number;
  storageUsed: number;
  storageMax: number;
}

interface NextObjectiveDto {
  key: string;
  label: string;
  href: string;
}

function formatPlanetClass(classId: number | null | undefined): string {
  return getStuClassLabel(classId);
}

const STARTER_PLANET_CLASS_DESCRIPTIONS = STU_CELESTIAL_CLASSES.filter(
  (definition) => definition.allowStart,
).map((definition) => [definition.code, definition.description] as const);

function InfoStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-swu-border bg-swu-bg/40 p-3">
      <p className="text-xs text-swu-muted mb-1">{label}</p>
      <p className="font-bold text-swu-accent break-words">{value}</p>
    </div>
  );
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [claimError, setClaimError] = useState('');
  const [_selection, setSelection] = useState<SelectionDto | null>(null);
  const [factions, setFactions] = useState<FactionOption[]>([]);
  const [sectors, setSectors] = useState<SectorOverview[]>([]);
  const [selectedFaction, setSelectedFaction] = useState<Faction | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<number | null>(null);
  const [selectedSector, setSelectedSector] = useState<SectorOption | null>(
    null,
  );
  const [systems, setSystems] = useState<StarSystemDto[]>([]);
  const [selectedSystemId, setSelectedSystemId] = useState<number | null>(null);
  const [planets, setPlanets] = useState<CelestialObjectDto[]>([]);
  const [selectedPlanetId, setSelectedPlanetId] = useState<number | null>(null);
  const [selectedZoneSlot, setSelectedZoneSlot] = useState<number | null>(
    null,
  );
  const [starterColony, setStarterColony] = useState<StarterColonyDto | null>(
    null,
  );
  const [nextObjective, setNextObjective] = useState<NextObjectiveDto | null>(
    null,
  );

  useEffect(() => {
    void loadInitial();
  }, []);

  async function loadInitial() {
    setLoading(true);
    setError('');
    try {
      const [profile, selectionRes, factionRes, sectorRes] = await Promise.all([
        api.get<UserWithOnboarding>('/auth/me'),
        api.get<SelectionDto>('/onboarding/selection'),
        api.get<FactionOption[]>('/factions'),
        api.get<SectorOverview[]>('/onboarding/sectors'),
      ]);

      setUser(profile);

      if (profile.starterColonyId) {
        navigate('/');
        return;
      }

      setSelection(selectionRes);
      setFactions(factionRes);
      setSectors(sectorRes);
      setSelectedLayerId(
        selectionRes.selectedLayerId ?? sectorRes[0]?.layerId ?? null,
      );
      setSelectedFaction(profile.faction ?? null);
      if (
        selectionRes.selectedSectorX !== null &&
        selectionRes.selectedSectorY !== null
      ) {
        setSelectedSector({
          layerId: selectionRes.selectedLayerId ?? sectorRes[0]?.layerId ?? 0,
          sectorX: selectionRes.selectedSectorX,
          sectorY: selectionRes.selectedSectorY,
          minX:
            selectionRes.selectedSectorX * (sectorRes[0]?.sectorSize ?? 20) + 1,
          minY:
            selectionRes.selectedSectorY * (sectorRes[0]?.sectorSize ?? 20) + 1,
          maxX:
            (selectionRes.selectedSectorX + 1) *
            (sectorRes[0]?.sectorSize ?? 20),
          maxY:
            (selectionRes.selectedSectorY + 1) *
            (sectorRes[0]?.sectorSize ?? 20),
          fieldCount: 0,
          systemCount: 0,
        });
      }
      if (selectionRes.selectedSystemId) {
        setSelectedSystemId(selectionRes.selectedSystemId);
      }
      if (selectionRes.selectedCelestialObjectId) {
        setSelectedPlanetId(selectionRes.selectedCelestialObjectId);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t('Failed to load onboarding'),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!selectedLayerId || !selectedSector) return;
    void loadSystems(
      selectedLayerId,
      selectedSector.sectorX,
      selectedSector.sectorY,
    );
  }, [selectedLayerId, selectedSector?.sectorX, selectedSector?.sectorY]);

  useEffect(() => {
    if (!selectedSystemId) return;
    void loadPlanets(selectedSystemId);
  }, [selectedSystemId]);

  async function loadSystems(
    layerId: number,
    sectorX: number,
    sectorY: number,
  ) {
    setSaving(true);
    setError('');
    try {
      const systemRes = await api.get<StarSystemDto[]>(
        `/onboarding/systems?layerId=${layerId}&sectorX=${sectorX}&sectorY=${sectorY}`,
      );
      setSystems(systemRes);
      setSelectedSystemId(null);
      setPlanets([]);
      setSelectedPlanetId(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t('Failed to load systems'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function loadPlanets(systemId: number) {
    setSaving(true);
    setError('');
    try {
      const planetRes = await api.get<CelestialObjectDto[]>(
        `/onboarding/planets?systemId=${systemId}`,
      );
      // Das Backend liefert SWU-Planeten (mit starterZones) oder - nur als
      // Fallback, wenn kein SWU-Starterplanet frei ist - STU M/L/O-Planeten.
      setPlanets(
        planetRes.filter(
          (planet) =>
            (planet.starterZones?.length ?? 0) > 0 ||
            isStarterPlanetClass(planet.classId),
        ),
      );
      setSelectedPlanetId(null);
      setSelectedZoneSlot(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : t('Failed to load planets'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function selectFaction(faction: Faction) {
    setSaving(true);
    setError('');
    try {
      await api.post<SelectionDto>('/onboarding/faction', { faction });
      const [profile, sectorRes] = await Promise.all([
        api.get<UserWithOnboarding>('/auth/me'),
        api.get<SectorOverview[]>('/onboarding/sectors'),
      ]);
      setUser(profile);
      setSelectedFaction(faction);
      setSectors(sectorRes);
      setSelectedLayerId(sectorRes[0]?.layerId ?? null);
      setSelectedSector(null);
      setSystems([]);
      setPlanets([]);
      setSelectedSystemId(null);
      setSelectedPlanetId(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : t('Fraktion konnte nicht gewählt werden'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function claimHomeworld() {
    if (!selectedPlanetId) return;
    setSaving(true);
    setClaimError('');
    try {
      const claimRes = await api.post<{
        starterColonyId: number;
        nextObjective?: NextObjectiveDto;
      }>('/onboarding/claim-homeworld', {
        celestialObjectId: selectedPlanetId,
        ...(selectedZoneSlot != null ? { zoneSlot: selectedZoneSlot } : {}),
      });
      const [profile, colony] = await Promise.all([
        api.get<UserWithOnboarding>('/auth/me'),
        api.get<StarterColonyDto>(`/colonies/${claimRes.starterColonyId}`),
      ]);
      setUser(profile);
      setStarterColony(colony);
      setNextObjective(claimRes.nextObjective ?? null);
    } catch (err) {
      setClaimError(
        err instanceof ApiError ? err.message : t('Failed to claim homeworld'),
      );
      if (selectedSystemId) await loadPlanets(selectedSystemId);
    } finally {
      setSaving(false);
    }
  }

  const activeLayer = useMemo(
    () =>
      sectors.find((sector) => sector.layerId === selectedLayerId) ??
      sectors[0],
    [sectors, selectedLayerId],
  );
  const sectorByCoord = useMemo(
    () =>
      new Map(
        (activeLayer?.sectors ?? []).map((sector) => [
          `${sector.sectorX}:${sector.sectorY}`,
          sector,
        ]),
      ),
    [activeLayer],
  );

  if (loading) {
    return (
      <div className="min-h-[calc(100svh-52px-56px-env(safe-area-inset-bottom,0px))] flex items-center justify-center text-swu-muted">
        {t('Loading onboarding...')}
      </div>
    );
  }

  if (starterColony) {
    return (
      <div className="min-h-[calc(100svh-52px-56px-env(safe-area-inset-bottom,0px))] bg-swu-bg text-swu-text px-3 py-4 md:px-6 md:py-10">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="bg-swu-surface border border-swu-border rounded-lg p-8">
            <p className="text-sm uppercase tracking-[0.3em] text-swu-muted mb-2">
              {t('Onboarding complete')}
            </p>
            <h1 className="text-3xl font-bold text-swu-accent">
              {t('Homeworld secured')}
            </h1>
            <p className="text-swu-muted mt-2">
              {t('Deine Heimatwelt ist bereit. Der nächste Schritt ist Forschung und Aufbau deiner Werft — dein erstes Schiff entsteht später im Spielverlauf.')}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-swu-surface border border-swu-border rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-swu-muted mb-2">
                  {t('Starter Colony')}
                </p>
                <h2 className="text-2xl font-bold text-swu-primary">
                  <BbCodeText text={starterColony.name} as="span" inlineOnly />
                </h2>
                <p className="text-sm text-swu-muted mt-1">
                  {starterColony.locationLabel || t('Unknown location')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <InfoStat
                  label={t('Population')}
                  value={`${starterColony.population}/${starterColony.populationMax}`}
                />
                <InfoStat
                  label={t('Energy')}
                  value={`${starterColony.energy}/${starterColony.energyMax}`}
                />
                <InfoStat
                  label={t('Storage')}
                  value={`${starterColony.storageUsed}/${starterColony.storageMax}`}
                />
                <InfoStat label={t('Colony ID')} value={`#${starterColony.id}`} />
              </div>
            </div>

            <div className="bg-swu-surface border border-swu-border rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-swu-muted mb-2">
                  {t('Naechster Schritt')}
                </p>
                <h2 className="text-2xl font-bold text-swu-primary">
                  {nextObjective?.label ?? t('Kolonie pruefen')}
                </h2>
                <p className="text-sm text-swu-muted mt-1">
                  {t('Baue zuerst deine Heimatwelt auf, starte Forschung und schalte den Werftbetrieb frei. So entsteht Schritt fuer Schritt deine erste eigene Flotte.')}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 text-sm">
                <InfoStat
                  label={t('Aufbaupfad')}
                  value={t('Forschung → Werfthub → Schiffbau')}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="bg-swu-primary hover:bg-swu-accent text-white font-bold py-3 px-6 rounded transition-colors"
            >
              {t('Open Maindesk')}
            </button>
            <button
              type="button"
              onClick={() => navigate(`/colonies?selected=${starterColony.id}`)}
              className="border border-swu-border hover:border-swu-primary text-swu-text py-3 px-6 rounded transition-colors"
            >
              {t('Open Colony')}
            </button>
            <button
              type="button"
              onClick={() => navigate(nextObjective?.href ?? '/research')}
              className="border border-swu-border hover:border-swu-primary text-swu-text py-3 px-6 rounded transition-colors"
            >
              {t('Forschung oeffnen')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedFactionOption =
    factions.find((faction) => faction.key === selectedFaction) ?? null;
  const selectedSystem =
    systems.find((system) => system.id === selectedSystemId) ?? null;
  const selectedPlanet =
    planets.find((planet) => planet.id === selectedPlanetId) ?? null;
  return (
    <div className="min-h-[calc(100svh-52px-56px-env(safe-area-inset-bottom,0px))] bg-swu-bg text-swu-text px-3 py-4 md:px-6 md:py-10">
      <div className="max-w-7xl mx-auto grid xl:grid-cols-[minmax(0,1fr)_340px] gap-8 items-start">
        <div className="space-y-8">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-swu-muted mb-2">
              {t('Kolonisierung')}
            </p>
            <h1 className="text-3xl font-bold text-swu-accent">
              {t('Heimatwelt waehlen')}
            </h1>
            <p className="text-swu-muted mt-2">
              {t('Waehle Sektor, System und Planet. Als Startplaneten werden nur kolonialisierbare M-, L- oder O-Klasse-Planeten angezeigt; andere Klassen benoetigen spaeter passende Technologie. Claim erstellt Starter-Kolonie mit Startressourcen. Dein erstes Schiff baust du spaeter ueber Forschung und Werft.')}
            </p>
          </div>

          {error && (
            <div className="bg-swu-danger/20 border border-swu-danger text-swu-text rounded p-3 text-sm">
              {error}
            </div>
          )}

          {!selectedFaction && (
            <section className="bg-swu-surface border border-swu-border rounded-lg p-6">
              <h2 className="text-lg font-bold mb-4">{t('1. Fraktion')}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {factions.filter((faction) => Object.values(Faction).includes(faction.key)).map((faction) => {
                  return (
                    <button
                      key={faction.id}
                      type="button"
                      disabled={
                        saving ||
                        !faction.isSelectable ||
                        !faction.hasFreePlayerSlots
                      }
                      onClick={() => void selectFaction(faction.key)}
                      className="rounded border border-swu-border p-4 text-left transition hover:border-swu-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-swu-border"
                    >
                      <span
                        className="mb-2 block h-1 w-12 rounded"
                        style={{ backgroundColor: faction.colorPrimary }}
                      />
                      <span className="font-bold text-swu-primary">
                        {faction.name}
                      </span>
                      {faction.playerLimit > 0 && (
                        <span className="ml-2 text-xs text-swu-muted">
                          {faction.playerCount}/{faction.playerLimit}
                          {!faction.hasFreePlayerSlots && ` ${t('– voll')}`}
                        </span>
                      )}
                      {!faction.isSelectable ? (
                        <span className="mt-2 block text-xs text-swu-muted">
                          {t('Derzeit nicht für neue Spieler wählbar')}
                        </span>
                      ) : (
                        !faction.hasFreePlayerSlots && (
                          <span className="mt-2 block text-xs text-swu-muted">
                            {t('Alle vorgesehenen Spielerplätze sind belegt')}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          {selectedFaction && (
            <section className="bg-swu-surface border border-swu-border rounded-lg p-6">
              <h2 className="text-lg font-bold mb-2">{t('Fraktion')}</h2>
              <p className="text-swu-primary font-bold">
                {selectedFactionOption?.name ?? selectedFaction}
              </p>
              <p className="text-sm text-swu-muted mt-1">
                {t('Deine Fraktion bleibt beim Weltreset erhalten.')}
              </p>
            </section>
          )}

          <section className="bg-swu-surface border border-swu-border rounded-lg p-6">
            <h2 className="text-lg font-bold mb-4">
              {selectedFaction ? t('1. Sektor') : t('2. Sektor')}
            </h2>
            <div className="flex items-center gap-3 mb-4">
              <label className="text-sm text-swu-muted">{t('Layer')}</label>
              <select
                value={selectedLayerId ?? ''}
                onChange={(event) => {
                  const nextLayerId = Number(event.target.value);
                  setSelectedLayerId(nextLayerId);
                  setSelectedSector(null);
                  setSystems([]);
                  setPlanets([]);
                  setSelectedSystemId(null);
                  setSelectedPlanetId(null);
                }}
                className="bg-swu-bg border border-swu-border rounded px-3 py-2"
              >
                {sectors.map((sector) => (
                  <option key={sector.layerId} value={sector.layerId}>
                    {sector.layerName}
                  </option>
                ))}
              </select>
            </div>

            {sectors.length === 0 && (
              <p className="text-swu-muted text-sm">
                {t('Keine Karte vorhanden. Ein Admin muss zuerst die Galaxie generieren.')}
              </p>
            )}

            {activeLayer && (
              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${activeLayer.sectorColumns}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({
                  length: activeLayer.sectorColumns * activeLayer.sectorRows,
                }).map((_, index) => {
                  const x = index % activeLayer.sectorColumns;
                  const y = Math.floor(index / activeLayer.sectorColumns);
                  const sector = sectorByCoord.get(`${x}:${y}`);
                  const active =
                    selectedSector?.sectorX === x &&
                    selectedSector?.sectorY === y;
                  const available = sector?.availableStarterPlanets ?? 0;
                  const disabled = saving || !sector || available <= 0;
                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      disabled={disabled}
                      onClick={() => sector && setSelectedSector(sector)}
                      className={`rounded border p-3 text-left min-h-28 transition ${
                        active
                          ? 'border-swu-accent bg-swu-accent/10'
                          : disabled
                            ? 'border-swu-border opacity-50'
                            : 'border-swu-border hover:border-swu-primary'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-swu-muted mb-1">
                        <span>{t('Sektor')}</span>
                        <span>
                          {FACTION_ZONE_LABELS[
                            sector?.dominantFactionZone ?? ''
                          ] ?? t('Unbekannt')}
                        </span>
                      </div>
                      <div className="font-bold">
                        {x + 1} | {y + 1}
                      </div>
                      <div className="mt-2 text-xs text-swu-muted">
                        {t('Systeme: {{value}}', { value: sector?.playableSystemCount ??
                          sector?.systemCount ??
                          0 })}
                      </div>
                      <div
                        className={`text-xs ${available > 0 ? 'text-swu-success' : 'text-red-300'}`}
                      >
                        {available > 0
                          ? t('Startwelten: {{available}}/{{totalStarterPlanets}}', { available, totalStarterPlanets: sector?.totalStarterPlanets ?? 0 })
                          : t('Keine freien Startwelten')}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="grid lg:grid-cols-2 gap-6">
            <div className="bg-swu-surface border border-swu-border rounded-lg p-6">
              <h2 className="text-lg font-bold mb-4">
                {selectedFaction ? t('2. System') : t('3. System')}
              </h2>
              <div className="space-y-3 max-h-[420px] overflow-auto pr-1">
                {systems.length === 0 && (
                  <p className="text-swu-muted text-sm">{t('Choose sector first.')}</p>
                )}
                {systems.map((system) => (
                  <button
                    key={system.id}
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setClaimError('');
                      setPlanets([]);
                      setSelectedPlanetId(null);
                      setSelectedSystemId(system.id);
                    }}
                    className={`w-full rounded border p-4 text-left transition ${
                      selectedSystemId === system.id
                        ? 'border-swu-accent bg-swu-accent/10'
                        : 'border-swu-border hover:border-swu-primary'
                    }`}
                  >
                    <div className="font-bold text-swu-primary">
                      {system.name}
                    </div>
                    <div className="text-xs text-swu-muted mt-1">
                      {t('Coordinates: {{cx}} | {{cy}}', { cx: system.cx, cy: system.cy })}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-swu-surface border border-swu-border rounded-lg p-6">
              <h2 className="text-lg font-bold mb-2">
                {selectedFaction ? t('3. Planet') : t('4. Planet')}
              </h2>
              <p className="text-xs text-swu-muted mb-4">
                {t('Als Heimatwelt sind SWU-Planeten mit den Biomen C (Gemaessigt) und E (Tropisch) moeglich. Nur wenn kein solcher Planet mehr frei ist, werden M-, L- und O-Klasse-Planeten angeboten.')}
              </p>
              <div className="space-y-3 max-h-[420px] overflow-auto pr-1">
                {planets.length === 0 && (
                  <p className="text-swu-muted text-sm">
                    {selectedSystemId
                      ? t('In diesem System gibt es keine geeigneten Startplaneten.')
                      : t('Choose system first.')}
                  </p>
                )}
                {planets.map((planet) => {
                  const zones = planet.starterZones ?? [];
                  const isSwu = zones.length > 0;
                  const classLabel = formatPlanetClass(planet.classId);
                  const selected = selectedPlanetId === planet.id;
                  return (
                    <div
                      key={planet.id}
                      className={`w-full rounded border p-4 text-left transition ${
                        selected
                          ? 'border-swu-accent bg-swu-accent/10'
                          : 'border-swu-border hover:border-swu-primary'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setClaimError('');
                          setSelectedPlanetId(planet.id);
                          setSelectedZoneSlot(zones[0]?.zoneSlot ?? null);
                        }}
                        className="w-full text-left flex items-center gap-4"
                      >
                        {planet.classId && (
                          <PlanetImg
                            classId={planet.classId}
                            name={planet.name}
                            className="w-12 h-12 object-contain shrink-0"
                          />
                        )}
                        <div>
                          <div className="font-bold text-swu-primary">
                            {planet.name ?? t('Planet {{id}}', { id: planet.id })}
                          </div>
                          <div className="text-xs text-swu-muted mt-1">
                            {t('Position: {{posX}} | {{posY}}', { posX: planet.posX, posY: planet.posY })}
                            {!isSwu && (
                              <>
                                {' '}
                                {t('· Klasse {{classLabel}}', { classLabel })}
                                <span className="ml-1 text-swu-muted/70">
                                  — {getStuClassDescription(planet.classId)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                      {isSwu && selected && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {zones.map((zone) => (
                            <button
                              key={zone.zoneSlot}
                              type="button"
                              disabled={saving}
                              onClick={() => setSelectedZoneSlot(zone.zoneSlot)}
                              className={`rounded border px-3 py-1 text-xs ${
                                selectedZoneSlot === zone.zoneSlot
                                  ? 'border-swu-accent bg-swu-accent/20 text-swu-accent'
                                  : 'border-swu-border text-swu-muted hover:border-swu-primary'
                              }`}
                            >
                              {t('{{label}} · Biom {{letter}}{{value}}', { label: zone.label, letter: zone.letter, value: zone.primaryBiome ? ` (${zone.primaryBiome})` : '' })}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 rounded border border-swu-border bg-swu-bg/40 p-4">
                <h4 className="text-xs font-bold text-swu-muted uppercase tracking-wide mb-2">
                  {t('Planetentypen')}
                </h4>
                <p className="text-xs text-swu-muted mb-2">
                  {t('Fallback (nur wenn kein SWU-Planet mit Biom C/E frei ist): M-, L- und O-Klasse.')}
                </p>
                <div className="space-y-1 text-xs text-swu-muted">
                  {STARTER_PLANET_CLASS_DESCRIPTIONS.map(([key, desc]) => (
                    <div key={key}>
                      <span className="font-bold text-swu-primary">
                        {t('{{key}}-Klasse:', { key })}
                      </span>{' '}
                      {desc}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="bg-swu-surface border border-swu-border rounded-lg p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold">{t('5. Claim')}</h2>
              <p className="text-sm text-swu-muted mt-1">
                {t('Final step. Creates your starter colony and stores starting resources there.')}
              </p>
              {claimError && (
                <p role="alert" className="mt-2 text-sm text-swu-danger">
                  {claimError}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={
                !selectedSector ||
                !selectedSystemId ||
                !selectedPlanetId ||
                saving
              }
              onClick={() => void claimHomeworld()}
              className="bg-swu-primary hover:bg-swu-accent disabled:opacity-50 text-white font-bold py-3 px-6 rounded transition-colors"
            >
              {saving ? t('Claiming...') : t('Claim Homeworld')}
            </button>
          </section>
        </div>

        <aside className="bg-swu-surface border border-swu-border rounded-lg p-6 space-y-4 sticky top-8">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-swu-muted mb-2">
              {t('Zusammenfassung')}
            </p>
            <h2 className="text-xl font-bold text-swu-accent">
              {t('Gewaehlter Pfad')}
            </h2>
            <p className="text-sm text-swu-muted mt-1">
              {t('Pruefe deine Auswahl vor der Gruendung deiner Heimatwelt.')}
            </p>
          </div>

          <InfoStat
            label={t('Faction')}
            value={selectedFactionOption?.name || t('Not selected')}
          />
          <InfoStat
            label={t('Sector')}
            value={
              selectedSector
                ? `${selectedSector.sectorX + 1} | ${selectedSector.sectorY + 1}`
                : t('Not selected')
            }
          />
          <InfoStat
            label={t('System')}
            value={selectedSystem?.name || t('Not selected')}
          />
          <InfoStat
            label={t('Planet')}
            value={
              selectedPlanet?.name ||
              (selectedPlanet ? t('Planet {{id}}', { id: selectedPlanet.id }) : t('Not selected'))
            }
          />
          <div className="rounded border border-swu-border bg-swu-bg/40 p-4 text-sm text-swu-muted">
            <p className="font-bold text-swu-primary mb-2">
              {t('Was bei der Gruendung passiert')}
            </p>
            <ul className="space-y-1 list-disc pl-4">
              <li>
                {t('Deine erste Kolonie wird auf dem gewaehlten Planeten gegruendet.')}
              </li>
              <li>{t('Startressourcen werden im Kolonielager eingelagert.')}</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
