import { useEffect, useRef, useState } from 'react';
import type { AdminGameDataReferences } from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { ApiError, api } from '../services/api';
import { EditorFields } from './admin-game-data/EditorFields';
import { CatalogEditor } from './admin-game-data/CatalogEditor';
import {
  cleanEntry,
  collectionPaths,
  displayedKey,
  keyFields,
  kindLabels,
  newEntry,
  payloadFor,
  recordSearchText,
  type Entry,
  type GameDataKind,
} from './admin-game-data/model';

type ShipBuildingData = {
  rumps: Entry[];
  classes: Entry[];
  layouts: Entry[];
  hangar: Entry[];
};
type FabricationData = { modules: Entry[]; items: Entry[]; stats: Entry[] };
type Collection = 'ship-building' | 'fabrication';
type PathPart = string | number;

const button =
  'rounded border border-swu-border px-3 py-2 text-sm hover:border-swu-accent aria-pressed:text-swu-accent disabled:opacity-50';
const input =
  'block w-full rounded border border-swu-border bg-swu-surface p-2 text-swu-text';
const tabKinds: GameDataKind[] = [
  'rump',
  'class',
  'layout',
  'hangar',
  'module',
  'item',
  'stats',
];
const shipKinds = new Set<GameDataKind>(['rump', 'class', 'layout', 'hangar']);
const removableKinds = new Set<GameDataKind>([
  'class',
  'module',
  'item',
  'stats',
]);
const blankShipData: ShipBuildingData = {
  rumps: [],
  classes: [],
  layouts: [],
  hangar: [],
};
const blankFabricationData: FabricationData = {
  modules: [],
  items: [],
  stats: [],
};

function collectionFor(kind: GameDataKind): Collection {
  return shipKinds.has(kind) ? 'ship-building' : 'fabrication';
}

function readError(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Spieldaten konnten nicht geladen oder gespeichert werden.';
}

function getRows(
  kind: GameDataKind,
  ship: ShipBuildingData,
  fab: FabricationData,
): Entry[] {
  switch (kind) {
    case 'rump':
      return ship.rumps;
    case 'class':
      return ship.classes;
    case 'layout':
      return ship.layouts;
    case 'hangar':
      return ship.hangar;
    case 'module':
      return fab.modules;
    case 'item':
      return fab.items;
    case 'stats':
      return fab.stats;
  }
}

function setAtPath(
  value: unknown,
  path: PathPart[],
  next: unknown,
  index = 0,
): unknown {
  if (index === path.length - 1 && next === undefined) {
    const part = path[index];
    if (Array.isArray(value)) {
      const copy = [...value];
      copy.splice(Number(part), 1);
      return copy;
    }
    if (value !== null && typeof value === 'object') {
      const copy = { ...(value as Entry) };
      delete copy[String(part)];
      return copy;
    }
  }
  if (index >= path.length) return next;
  const part = path[index];
  const current =
    value !== null && typeof value === 'object'
      ? value
      : typeof part === 'number'
        ? []
        : {};
  if (Array.isArray(current)) {
    const copy = [...current];
    copy[Number(part)] = setAtPath(copy[Number(part)], path, next, index + 1);
    return copy;
  }
  return {
    ...(current as Entry),
    [String(part)]: setAtPath(
      Reflect.get(current, String(part)),
      path,
      next,
      index + 1,
    ),
  };
}

function jsonSecretError(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return 'Projektilresistenzen müssen ein JSON-Objekt sein.';
  }
  const allowed = new Set([
    'PROTON',
    'QUANTUM',
    'HEAVY_QUANTUM',
    'PLASMA',
    'HEAVY_PLASMA',
  ]);
  for (const [key, amount] of Object.entries(value)) {
    if (!allowed.has(key)) return `Unbekannter Projektiltyp: ${key}.`;
    if (
      !Number.isInteger(amount) ||
      Number(amount) < 0 ||
      Number(amount) > 100
    ) {
      return `${key} muss eine ganze Zahl zwischen 0 und 100 sein.`;
    }
  }
  return undefined;
}

function checkBlankNumbers(
  kind: GameDataKind,
  value: Entry,
): string | undefined {
  const requiredFields: Record<GameDataKind, string[]> = {
    rump: ['moduleLevel'],
    class: [
      'buildTimeTicks',
      'cargoCapacity',
      'crewMin',
      'crewMax',
      'hullBase',
      'shieldBase',
      'epsBase',
      'batteryBase',
      'reactorBase',
      'warpdriveBase',
      'evadeBase',
      'hitChanceBase',
      'sensorRangeBase',
      'torpedoStorageBase',
      'flightEnergyCost',
      'sizeClass',
    ],
    layout: [],
    hangar: [
      'crewRequired',
      'startEnergyCost',
      'buildEnergyCost',
      'defaultTorpedoAmount',
    ],
    module: ['maxLevel'],
    item: ['outputAmount', 'durationSeconds'],
    stats: [
      'level',
      'upgradeFactor',
      'downgradeFactor',
      'crew',
      'energyCost',
      'defaultFactor',
    ],
  };
  const label = (field: string) =>
    (
      ({
        crewMin: 'Mindestcrew',
        crewMax: 'Maximalcrew',
        moduleLevel: 'Modulstufe',
        sizeClass: 'Größenklasse',
        buildTimeTicks: 'Bauzeit',
        cargoCapacity: 'Laderaum',
        hullBase: 'Basishülle',
        shieldBase: 'Basisschild',
        epsBase: 'Basis-EPS',
        batteryBase: 'Batterie',
        reactorBase: 'Reaktor',
        warpdriveBase: 'Antrieb',
        evadeBase: 'Ausweichchance',
        hitChanceBase: 'Trefferchance',
        sensorRangeBase: 'Sensorreichweite',
        torpedoStorageBase: 'Torpedolager',
        flightEnergyCost: 'Flugenergie',
        crewRequired: 'Benötigte Crew',
        startEnergyCost: 'Start-Energiekosten',
        buildEnergyCost: 'Bau-Energiekosten',
        defaultTorpedoAmount: 'Standardtorpedos',
        maxLevel: 'Maximalstufe',
        outputAmount: 'Ausgabemenge',
        durationSeconds: 'Fertigungsdauer',
        level: 'Stufe',
        upgradeFactor: 'Aufwertungsfaktor',
        downgradeFactor: 'Abwertungsfaktor',
        crew: 'Crewbedarf',
        energyCost: 'Energiekosten',
        defaultFactor: 'Standardfaktor',
      }) as Record<string, string>
    )[field] ?? field;
  for (const field of requiredFields[kind]) {
    if (value[field] === '') return `${label(field)} muss ausgefüllt werden.`;
  }
  if (
    kind === 'class' &&
    value.category !== 'STATION' &&
    (value.sizeClass === '' || value.sizeClass == null)
  ) {
    return 'Größenklasse muss ausgefüllt werden.';
  }
  const rowLists: Array<[unknown, string, string]> = [
    [value.buildCosts, 'amount', 'Baukosten'],
    [value.startCosts, 'amount', 'Startkosten'],
    [value.costs, 'amount', 'Fertigungskosten'],
  ];
  for (const [candidate, numberField, name] of rowLists) {
    if (!Array.isArray(candidate)) continue;
    for (let index = 0; index < candidate.length; index += 1) {
      const row = candidate[index] as Entry;
      if (row[numberField] === '')
        return `${name}, Zeile ${index + 1}: Menge muss ausgefüllt werden.`;
      if (row.commodityId === '' || row.commodityId == null)
        return `${name}, Zeile ${index + 1}: Ware auswählen.`;
    }
  }
  if (kind === 'class' && value.station && typeof value.station === 'object') {
    const station = value.station as Entry;
    if (station.requiredWorkbees === '')
      return 'Benötigte Arbeitsdroiden müssen ausgefüllt werden.';
    if (station.dockCapacity === '')
      return 'Andockkapazität muss ausgefüllt werden.';
  }
  if (kind === 'rump') {
    const positions =
      value.positions && typeof value.positions === 'object'
        ? (value.positions as Entry)
        : {};
    if (Object.values(positions).some((number) => number === ''))
      return 'Crewposten müssen ausgefüllt werden.';
    const rules =
      value.moduleRules && typeof value.moduleRules === 'object'
        ? (value.moduleRules as Entry)
        : {};
    for (const rule of Object.values(rules)) {
      if (
        rule &&
        typeof rule === 'object' &&
        Object.values(rule as Entry).some((number) => number === '')
      ) {
        return 'Alle Werte einer Modulregel müssen ausgefüllt werden.';
      }
    }
  }
  if (kind === 'layout' && Array.isArray(value.slots)) {
    for (let index = 0; index < value.slots.length; index += 1) {
      const slot = value.slots[index] as Entry;
      if (['anchorX', 'anchorY', 'order'].some((field) => slot[field] === '')) {
        return `Slot ${index + 1}: Position und Reihenfolge müssen ausgefüllt werden.`;
      }
    }
  }
  if (
    kind === 'class' &&
    typeof value.crewMin === 'number' &&
    typeof value.crewMax === 'number' &&
    value.crewMax < value.crewMin
  ) {
    return 'Maximalcrew muss mindestens so hoch wie die Mindestcrew sein.';
  }
  return undefined;
}

export function AdminGameDataPage() {
  const [editorMode, setEditorMode] = useState<'ship-building' | 'catalog'>(
    'ship-building',
  );
  const [kind, setKind] = useState<GameDataKind>('rump');
  const [ship, setShip] = useState<ShipBuildingData>(blankShipData);
  const [fabrication, setFabrication] =
    useState<FabricationData>(blankFabricationData);
  const [references, setReferences] = useState<AdminGameDataReferences>();
  const [selected, setSelected] = useState<Entry | null>(null);
  const [form, setForm] = useState<Entry>(() => newEntry('rump'));
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>({});
  const [numberErrors, setNumberErrors] = useState<Record<string, string>>({});
  const loaded = useRef(new Set<Collection>());
  const pending = useRef(new Map<Collection, Promise<void>>());
  const referenceLoaded = useRef(false);
  const referencePending = useRef<Promise<AdminGameDataReferences> | null>(
    null,
  );
  const entries = getRows(kind, ship, fabrication);
  const filteredEntries = entries.filter((row) =>
    recordSearchText(kind, row, references).includes(
      search.trim().toLocaleLowerCase(),
    ),
  );

  async function loadCollection(target: GameDataKind, force = false) {
    const collection = collectionFor(target);
    if (!force && loaded.current.has(collection)) return;
    const existing = pending.current.get(collection);
    if (existing) return existing;
    const request = (async () => {
      setLoading(true);
      try {
        if (collection === 'ship-building') {
          const next = await api.get<ShipBuildingData>(
            '/admin/game-data/ship-building',
          );
          setShip(next);
        } else {
          const next = await api.get<FabricationData>(
            '/admin/game-data/fabrication',
          );
          setFabrication(next);
        }
        loaded.current.add(collection);
      } finally {
        pending.current.delete(collection);
        setLoading(false);
      }
    })();
    pending.current.set(collection, request);
    return request;
  }

  async function loadReferences(force = false) {
    if (!force && referenceLoaded.current && references) return references;
    if (referencePending.current) return referencePending.current;
    const request = api
      .get<AdminGameDataReferences>('/admin/game-data/references')
      .then((next) => {
        setReferences(next);
        referenceLoaded.current = true;
        return next;
      })
      .finally(() => {
        referencePending.current = null;
      });
    referencePending.current = request;
    return request;
  }

  useEffect(() => {
    void Promise.all([loadCollection('rump'), loadReferences()]).catch(
      (loadError) => setError(readError(loadError)),
    );
  }, []);

  function resetEditor(next: GameDataKind, row: Entry | null = null) {
    setKind(next);
    setSelected(row);
    setForm(row ? cleanEntry(next, row) : newEntry(next));
    setJsonDrafts({});
    setNumberErrors({});
    setError('');
    setSearch('');
  }

  function selectTab(next: GameDataKind) {
    resetEditor(next);
    void Promise.all([loadCollection(next), loadReferences()]).catch(
      (loadError) => setError(readError(loadError)),
    );
  }

  function setField(path: PathPart[], value: unknown) {
    setForm((current) => setAtPath(current, path, value) as Entry);
  }

  function setClassCategory(category: string) {
    setForm((current) => {
      const next: Entry = { ...current, category };
      if (category === 'STATION') {
        delete next.buildMode;
        delete next.sizeClass;
      } else if (current.category === 'STATION') {
        delete next.station;
        next.buildMode = '';
        next.sizeClass = '';
      }
      return next;
    });
    clearNumberErrors('sizeClass');
    if (category !== 'STATION') clearNumberErrors('station.');
  }

  function setNumberError(path: PathPart[], label: string, invalid: boolean) {
    const key = path.map(String).join('.');
    setNumberErrors((current) => {
      const next = { ...current };
      if (invalid) next[key] = label;
      else delete next[key];
      return next;
    });
  }

  function clearNumberErrors(prefix: string) {
    setNumberErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(prefix)),
      ),
    );
  }

  async function refreshAfterChange() {
    await Promise.all([loadCollection(kind, true), loadReferences(true)]);
  }

  async function save() {
    setError('');
    const firstNumberError = Object.values(numberErrors)[0];
    if (firstNumberError) {
      setError(`${firstNumberError} muss ausgefüllt werden.`);
      return;
    }
    const blankNumberError = checkBlankNumbers(kind, form);
    if (blankNumberError) {
      setError(blankNumberError);
      return;
    }
    const value = { ...form };
    if (kind === 'item' && Array.isArray(value.researchRequirements)) {
      const requirements = value.researchRequirements as Array<{
        faction?: unknown;
        techId?: unknown;
      }>;
      if (
        requirements.some(
          (requirement) =>
            typeof requirement.faction !== 'string' ||
            !Number.isInteger(requirement.techId) ||
            Number(requirement.techId) <= 0,
        )
      ) {
        setError(
          'Für jede Forschungsfraktion muss eine gültige Forschung ausgewählt werden.',
        );
        return;
      }
      if (
        new Set(requirements.map((requirement) => requirement.faction)).size !==
        requirements.length
      ) {
        setError('Jede Fraktion darf nur eine Forschungsvoraussetzung haben.');
        return;
      }
      if (requirements.length === 1) {
        value.researchId = requirements[0].techId;
        delete value.researchRequirements;
      } else if (requirements.length > 1) {
        value.researchId = null;
      } else {
        delete value.researchRequirements;
      }
    }
    for (const [path, draft] of Object.entries(jsonDrafts)) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(draft);
      } catch {
        setError('Projektilresistenzen enthalten ungültiges JSON.');
        return;
      }
      if (path === 'secret.projectileResistances') {
        const validationError = jsonSecretError(parsed);
        if (validationError) {
          setError(validationError);
          return;
        }
        value.secret = {
          ...(value.secret && typeof value.secret === 'object'
            ? (value.secret as Entry)
            : {}),
          projectileResistances: parsed,
        };
      }
    }
    if (
      kind === 'class' &&
      typeof value.crewMin === 'number' &&
      typeof value.crewMax === 'number' &&
      value.crewMax < value.crewMin
    ) {
      setError('Maximalcrew muss mindestens so hoch wie die Mindestcrew sein.');
      return;
    }
    if (
      (kind === 'rump' || kind === 'layout' || kind === 'hangar') &&
      !value.shipClassKey
    ) {
      setError('Bitte eine Schiffsklasse auswählen.');
      return;
    }
    if (kind === 'class' && !value.key) {
      setError('Bitte einen Schiffsklassenschlüssel eingeben.');
      return;
    }
    if (kind === 'class' && value.category === 'STATION' && !value.station) {
      setError('Stationsmerkmale müssen angelegt werden.');
      return;
    }
    const body = payloadFor(kind, value);
    const key = selected?.[keyFields[kind]] ?? body[keyFields[kind]];
    if (
      selected &&
      String(body[keyFields[kind]]) !== String(selected[keyFields[kind]])
    ) {
      setError('Der Eintragsschlüssel ist unveränderlich.');
      return;
    }
    if (
      kind === 'item' &&
      selected &&
      body.outputCommodityId !== selected.outputCommodityId
    ) {
      setError(
        'Die Ausgabeware eines bestehenden Fertigungspostens ist unveränderlich.',
      );
      return;
    }
    setBusy(true);
    try {
      if (selected) {
        await api.put(
          `${collectionPaths[kind]}/${encodeURIComponent(String(key))}`,
          body,
        );
      } else {
        await api.post(collectionPaths[kind], body);
      }
      try {
        await refreshAfterChange();
        resetEditor(kind);
      } catch (reloadError) {
        setError(
          `Gespeichert, aber Listen oder Referenzen konnten nicht aktualisiert werden: ${readError(reloadError)}`,
        );
      }
    } catch (saveError) {
      setError(readError(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selected || !removableKinds.has(kind)) return;
    if (!window.confirm('Diesen Eintrag löschen?')) return;
    const key = selected[keyFields[kind]];
    setBusy(true);
    setError('');
    try {
      await api.delete(
        `${collectionPaths[kind]}/${encodeURIComponent(String(key))}`,
      );
      try {
        await refreshAfterChange();
        resetEditor(kind);
      } catch (reloadError) {
        setError(
          `Gelöscht, aber Listen oder Referenzen konnten nicht aktualisiert werden: ${readError(reloadError)}`,
        );
      }
    } catch (deleteError) {
      setError(readError(deleteError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="space-y-6 p-6">
      <PageHeader
        segments={[{ label: 'Admin', to: '/admin' }, { label: 'Spieldaten' }]}
      >
        Spielinhalte und Beziehungen bearbeiten
      </PageHeader>
      <nav className="flex flex-wrap gap-2" aria-label="Spieldateneditor">
        <button
          type="button"
          className={button}
          aria-pressed={editorMode === 'ship-building'}
          onClick={() => setEditorMode('ship-building')}
        >
          Schiffsbau und Fertigung
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={editorMode === 'catalog'}
          onClick={() => setEditorMode('catalog')}
        >
          Datenbankkatalog
        </button>
      </nav>
      {editorMode === 'catalog' ? (
        <CatalogEditor />
      ) : (
        <>
          <nav className="flex flex-wrap gap-2" aria-label="Spieldatenbereich">
            {tabKinds.map((next) => (
              <button
                key={next}
                type="button"
                disabled={busy}
                className={button}
                onClick={() => selectTab(next)}
                aria-pressed={kind === next}
              >
                {kindLabels[next]}
              </button>
            ))}
          </nav>
          {error && <p role="alert">{error}</p>}
          <div className="grid gap-6 md:grid-cols-[minmax(14rem,1fr)_2fr]">
            <section
              aria-label="Einträge"
              className="max-h-[65vh] space-y-2 overflow-auto"
            >
              <label className="block text-sm">
                Suchen
                <input
                  aria-label="Einträge suchen"
                  className={input}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() => resetEditor(kind)}
              >
                Neu anlegen
              </button>
              {loading && <p role="status">Einträge werden geladen …</p>}
              {filteredEntries.map((row) => {
                const key = String(row[keyFields[kind]]);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    className="block w-full text-left text-sm hover:text-swu-accent aria-pressed:text-swu-accent"
                    aria-pressed={row === selected}
                    onClick={() => resetEditor(kind, row)}
                  >
                    {displayedKey(kind, row, references)}
                  </button>
                );
              })}
              {!loading && filteredEntries.length === 0 && (
                <p>Keine Einträge</p>
              )}
            </section>
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <legend className="font-medium">
                {selected
                  ? `Bearbeiten: ${displayedKey(kind, selected, references)}`
                  : `Neuer Eintrag – ${kindLabels[kind]}`}
              </legend>
              <EditorFields
                kind={kind}
                form={form}
                references={references}
                key={`${kind}:${selected ? String(selected[keyFields[kind]]) : 'new'}`}
                selected={selected !== null}
                jsonDrafts={jsonDrafts}
                setJsonDrafts={setJsonDrafts}
                setField={setField}
                setClassCategory={setClassCategory}
                setNumberError={setNumberError}
                clearNumberErrors={clearNumberErrors}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {selected ? 'Änderungen speichern' : 'Anlegen'}
                </button>
                {selected && removableKinds.has(kind) && (
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => void remove()}
                  >
                    Löschen
                  </button>
                )}
              </div>
            </fieldset>
          </div>
        </>
      )}
    </main>
  );
}
