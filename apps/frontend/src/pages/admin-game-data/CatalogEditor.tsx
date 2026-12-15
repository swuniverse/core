import { useEffect, useMemo, useState } from 'react';
import type {
  CatalogEditorCollection,
  CatalogEditorDomain,
  CatalogEditorEntry,
  CatalogEditorField,
  CatalogEditorOption,
  CatalogEditorSchema,
} from '@swuniverse/shared';
import { NumberInput } from '../../components/NumberInput';
import { ApiError, api } from '../../services/api';

type PathPart = string | number;
type JsonDraft = { path: PathPart[]; value: string };

const button =
  'rounded border border-swu-border px-3 py-2 text-sm hover:border-swu-accent disabled:opacity-50';
const input =
  'mt-1 block w-full rounded border border-swu-border bg-swu-surface p-2 text-swu-text';

function readError(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Katalogdaten konnten nicht geladen oder gespeichert werden.';
}

function pathKey(path: PathPart[]): string {
  return JSON.stringify(path);
}

function setAtPath(
  value: unknown,
  path: PathPart[],
  next: unknown,
  index = 0,
): unknown {
  const part = path[index];
  if (index === path.length - 1 && next === undefined) {
    if (Array.isArray(value)) {
      const copy = [...value];
      copy.splice(Number(part), 1);
      return copy;
    }
    if (value !== null && typeof value === 'object') {
      const copy = { ...(value as CatalogEditorEntry) };
      delete copy[String(part)];
      return copy;
    }
  }
  if (index >= path.length) return next;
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
    ...(current as CatalogEditorEntry),
    [String(part)]: setAtPath(
      Reflect.get(current, String(part)),
      path,
      next,
      index + 1,
    ),
  };
}

function defaultValue(field: CatalogEditorField): unknown {
  if (field.nullable) return null;
  switch (field.type) {
    case 'text':
      return '';
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'select':
      return field.options?.[0]?.value ?? '';
    case 'object':
      return Object.fromEntries(
        (field.fields ?? [])
          .filter((child) => child.required)
          .map((child) => [child.key, defaultValue(child)]),
      );
    case 'list':
      return [];
    case 'map':
      return {};
    case 'json':
      return null;
  }
}

function requiredError(
  field: CatalogEditorField,
  value: unknown,
  present: boolean,
  path: string,
): string | undefined {
  if (!present || value === undefined) {
    return field.required ? `${path} ist erforderlich.` : undefined;
  }
  if (value === null) {
    return field.required && !field.nullable
      ? `${path} darf nicht leer sein.`
      : undefined;
  }
  if (field.required && field.type === 'text' && value === '')
    return `${path} ist erforderlich.`;
  if (
    field.required &&
    field.type === 'number' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  )
    return `${path} muss eine gültige Zahl enthalten.`;
  if (
    field.required &&
    (field.type === 'select' || field.reference) &&
    value === ''
  )
    return `${path} ist erforderlich.`;
  if (field.type === 'object' && value && typeof value === 'object') {
    for (const child of field.fields ?? []) {
      const error = requiredError(
        child,
        Reflect.get(value, child.key),
        Object.hasOwn(value, child.key),
        `${path} / ${child.label}`,
      );
      if (error) return error;
    }
  }
  if (field.type === 'list' && Array.isArray(value) && field.item) {
    for (let index = 0; index < value.length; index += 1) {
      const error = requiredError(
        field.item,
        value[index],
        true,
        `${path}, Zeile ${index + 1}`,
      );
      if (error) return error;
    }
  }
  if (
    field.type === 'map' &&
    value &&
    typeof value === 'object' &&
    field.item
  ) {
    for (const [key, entry] of Object.entries(value)) {
      const error = requiredError(field.item, entry, true, `${path} / ${key}`);
      if (error) return error;
    }
  }
  return undefined;
}

function referenceOptions(
  field: CatalogEditorField,
  schema: CatalogEditorSchema,
): CatalogEditorOption[] {
  return (
    field.options ??
    (field.reference ? schema.references[field.reference] : undefined) ??
    []
  );
}

function keyOf(collection: CatalogEditorCollection, entry: CatalogEditorEntry) {
  return JSON.stringify(collection.keyFields.map((field) => entry[field]));
}

function rowName(
  collection: CatalogEditorCollection,
  entry: CatalogEditorEntry,
  schema: CatalogEditorSchema,
): string {
  if (collection.keyFields.includes('_position') && entry.value !== undefined)
    return `${String(entry.value)} (${String(entry._position)})`;
  const labelField = collection.fields.find((field) =>
    ['name', 'label', 'displayName', 'itemKey', 'shortName'].includes(
      field.key,
    ),
  );
  const value = labelField ? entry[labelField.key] : undefined;
  const key = collection.keyFields
    .map((field) => entry[field])
    .filter((part) => part !== undefined)
    .join(' / ');
  if (value !== undefined && value !== null && value !== '')
    return key ? `${String(value)} (${key})` : String(value);
  const keyField = collection.fields.find(
    (field) => field.key === collection.keyFields[0],
  );
  const option = keyField
    ? referenceOptions(keyField, schema).find(
        (choice) => String(choice.value) === String(entry[keyField.key]),
      )
    : undefined;
  return option?.label ?? (key || collection.label);
}

function searchText(
  value: unknown,
  fields: CatalogEditorField[],
  schema: CatalogEditorSchema,
): string {
  const parts = [JSON.stringify(value)];
  for (const field of fields) {
    const objectValue = value !== null && typeof value === 'object';
    const fieldValue = objectValue ? Reflect.get(value, field.key) : value;
    if (field.reference) {
      parts.push(
        ...referenceOptions(field, schema)
          .filter((option) => String(option.value) === String(fieldValue))
          .map((option) => option.label),
      );
    }
    if (field.type === 'object' && field.fields && fieldValue)
      parts.push(searchText(fieldValue, field.fields, schema));
    if (field.type === 'list' && field.item && Array.isArray(fieldValue))
      parts.push(
        ...fieldValue.map((item) =>
          searchText(
            item,
            field.item!.type === 'object'
              ? (field.item!.fields ?? [])
              : [field.item!],
            schema,
          ),
        ),
      );
    if (
      field.type === 'map' &&
      field.item &&
      fieldValue !== null &&
      typeof fieldValue === 'object'
    )
      parts.push(
        ...Object.values(fieldValue).map((item) =>
          searchText(
            item,
            field.item!.type === 'object'
              ? (field.item!.fields ?? [])
              : [field.item!],
            schema,
          ),
        ),
      );
  }
  return parts.join(' ').toLocaleLowerCase();
}

type StructuredFieldProps = {
  field: CatalogEditorField;
  path: PathPart[];
  value: unknown;
  present: boolean;
  schema: CatalogEditorSchema;
  selectedKeys: Set<string>;
  jsonDrafts: Record<string, JsonDraft>;
  setJsonDraft: (path: PathPart[], value: string) => void;
  setValue: (path: PathPart[], value: unknown) => void;
};

function StructuredField(props: StructuredFieldProps) {
  const {
    field,
    path,
    value,
    present,
    schema,
    selectedKeys,
    jsonDrafts,
    setJsonDraft,
    setValue,
  } = props;
  const isKey = path.length === 1 && selectedKeys.has(field.key);
  const status = !present ? 'unset' : value === null ? 'null' : 'value';
  const optional = field.required === false;
  const label = field.label || field.key;
  const statusId = `catalog-status-${pathKey(path).replaceAll(/[^\w-]/g, '_')}`;
  const stateControl = (optional || field.nullable) && (
    <div className="text-sm">
      <label htmlFor={statusId}>{label} Status</label>
      <select
        id={statusId}
        aria-label={`${label} Status`}
        className={input}
        disabled={isKey}
        value={status}
        onChange={(event) => {
          if (event.target.value === 'unset') setValue(path, undefined);
          else if (event.target.value === 'null') setValue(path, null);
          else setValue(path, defaultValue(field));
        }}
      >
        <option value="value">Wert</option>
        {optional && <option value="unset">Nicht gesetzt</option>}
        {field.nullable && <option value="null">Null</option>}
      </select>
    </div>
  );

  if (status !== 'value')
    return (
      <div className="space-y-2" data-field={field.key}>
        {stateControl}
      </div>
    );

  if (field.type === 'object') {
    const object =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as CatalogEditorEntry)
        : {};
    return (
      <fieldset
        className="space-y-3 rounded border border-swu-border p-3"
        data-field={field.key}
      >
        {stateControl}
        <legend className="px-1 text-sm font-medium">{label}</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {(field.fields ?? []).map((child) => (
            <StructuredField
              key={`${pathKey(path)}:${child.key}`}
              field={child}
              path={[...path, child.key]}
              value={object[child.key]}
              present={Object.hasOwn(object, child.key)}
              schema={schema}
              selectedKeys={selectedKeys}
              jsonDrafts={jsonDrafts}
              setJsonDraft={setJsonDraft}
              setValue={setValue}
            />
          ))}
        </div>
      </fieldset>
    );
  }

  if (field.type === 'list') {
    const rows = Array.isArray(value) ? value : [];
    return (
      <section
        className="space-y-2 md:col-span-2"
        aria-label={label}
        data-field={field.key}
      >
        {stateControl}
        <h3 className="font-medium">{label}</h3>
        {rows.map((row, index) => (
          <div
            className="space-y-2 rounded border border-swu-border p-3"
            key={`${pathKey(path)}:${index}`}
          >
            {field.item && (
              <StructuredField
                field={{
                  ...field.item,
                  label: `${label} – Zeile ${index + 1}`,
                }}
                path={[...path, index]}
                value={row}
                present
                schema={schema}
                selectedKeys={selectedKeys}
                jsonDrafts={jsonDrafts}
                setJsonDraft={setJsonDraft}
                setValue={setValue}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} nach oben`}
                disabled={index === 0}
                onClick={() => {
                  const next = [...rows];
                  [next[index - 1], next[index]] = [
                    next[index],
                    next[index - 1],
                  ];
                  setValue(path, next);
                }}
              >
                Nach oben
              </button>
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} nach unten`}
                disabled={index === rows.length - 1}
                onClick={() => {
                  const next = [...rows];
                  [next[index], next[index + 1]] = [
                    next[index + 1],
                    next[index],
                  ];
                  setValue(path, next);
                }}
              >
                Nach unten
              </button>
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} entfernen`}
                onClick={() =>
                  setValue(
                    path,
                    rows.filter((_, n) => n !== index),
                  )
                }
              >
                Entfernen
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className={button}
          onClick={() =>
            setValue(path, [...rows, defaultValue(field.item ?? field)])
          }
        >
          {label} hinzufügen
        </button>
      </section>
    );
  }

  if (field.type === 'map') {
    const object =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as CatalogEditorEntry)
        : {};
    const rows = Object.entries(object);
    const writeRows = (next: Array<[string, unknown]>) =>
      setValue(path, Object.fromEntries(next));
    return (
      <section
        className="space-y-2 md:col-span-2"
        aria-label={label}
        data-field={field.key}
      >
        {stateControl}
        <h3 className="font-medium">{label}</h3>
        {rows.map(([key, rowValue], index) => (
          <div
            className="grid items-end gap-2 rounded border border-swu-border p-3 sm:grid-cols-[1fr_2fr_auto]"
            key={`${pathKey(path)}:${index}`}
          >
            <label className="block text-sm">
              Schlüssel
              <input
                aria-label={`${label} Schlüssel ${index + 1}`}
                className={input}
                value={key}
                onChange={(event) => {
                  const nextKey = event.target.value;
                  if (
                    !nextKey ||
                    (nextKey !== key && Object.hasOwn(object, nextKey))
                  )
                    return;
                  const next = [...rows] as Array<[string, unknown]>;
                  next[index] = [nextKey, rowValue];
                  writeRows(next);
                }}
              />
            </label>
            {field.item && (
              <StructuredField
                field={{ ...field.item, label: `${label} Wert ${index + 1}` }}
                path={[...path, key]}
                value={rowValue}
                present
                schema={schema}
                selectedKeys={selectedKeys}
                jsonDrafts={jsonDrafts}
                setJsonDraft={setJsonDraft}
                setValue={setValue}
              />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} nach oben`}
                disabled={index === 0}
                onClick={() => {
                  const next = [...rows] as Array<[string, unknown]>;
                  [next[index - 1], next[index]] = [
                    next[index],
                    next[index - 1],
                  ];
                  writeRows(next);
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} nach unten`}
                disabled={index === rows.length - 1}
                onClick={() => {
                  const next = [...rows] as Array<[string, unknown]>;
                  [next[index], next[index + 1]] = [
                    next[index + 1],
                    next[index],
                  ];
                  writeRows(next);
                }}
              >
                ↓
              </button>
              <button
                type="button"
                className={button}
                aria-label={`${label} Zeile ${index + 1} entfernen`}
                onClick={() => writeRows(rows.filter((_, n) => n !== index))}
              >
                Entfernen
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className={button}
          onClick={() => {
            let index = rows.length + 1;
            let nextKey = `new${index}`;
            while (Object.hasOwn(object, nextKey)) {
              index += 1;
              nextKey = `new${index}`;
            }
            writeRows([...rows, [nextKey, defaultValue(field.item ?? field)]]);
          }}
        >
          {label} hinzufügen
        </button>
      </section>
    );
  }

  if (field.type === 'json') {
    const draft = jsonDrafts[pathKey(path)]?.value;
    return (
      <div className="space-y-1 text-sm md:col-span-2" data-field={field.key}>
        {stateControl}
        <label className="block">
          {label} (JSON)
          <textarea
            aria-label={`${label} JSON`}
            className={`${input} min-h-28 font-mono`}
            value={draft ?? JSON.stringify(value, null, 2)}
            onChange={(event) => setJsonDraft(path, event.target.value)}
          />
        </label>
      </div>
    );
  }

  if (field.type === 'boolean') {
    return (
      <div className="space-y-2" data-field={field.key}>
        {stateControl}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            aria-label={label}
            checked={value === true}
            disabled={isKey}
            onChange={(event) => setValue(path, event.target.checked)}
          />
          {label}
        </label>
      </div>
    );
  }

  if (field.type === 'select' || field.reference) {
    const choices = referenceOptions(field, schema);
    const selectedValue = String(value ?? '');
    const options =
      value === undefined ||
      value === null ||
      value === '' ||
      choices.some((choice) => String(choice.value) === selectedValue)
        ? choices
        : [
            { value: value as string | number, label: String(value) },
            ...choices,
          ];
    return (
      <label className="block text-sm" data-field={field.key}>
        {stateControl}
        {label}
        <select
          aria-label={label}
          className={input}
          disabled={isKey}
          value={selectedValue}
          onChange={(event) => {
            const choice = options.find(
              (option) => String(option.value) === event.target.value,
            );
            setValue(path, choice?.value ?? event.target.value);
          }}
        >
          <option value="">Auswählen</option>
          {options.map((option, index) => (
            <option
              key={`${String(option.value)}:${index}`}
              value={String(option.value)}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'number') {
    return (
      <label className="block text-sm" data-field={field.key}>
        {stateControl}
        {label}
        <NumberInput
          aria-label={label}
          className={input}
          disabled={isKey}
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(event) =>
            setValue(
              path,
              event.target.value === '' ? '' : Number(event.target.value),
            )
          }
        />
      </label>
    );
  }

  return (
    <label className="block text-sm" data-field={field.key}>
      {stateControl}
      {label}
      <input
        type="text"
        aria-label={label}
        className={input}
        disabled={isKey}
        value={value == null ? '' : String(value)}
        onChange={(event) => setValue(path, event.target.value)}
      />
    </label>
  );
}

function emptyEntry(
  domain: CatalogEditorDomain,
  collection: CatalogEditorCollection,
  rows: CatalogEditorEntry[],
): CatalogEditorEntry {
  const entry: CatalogEditorEntry = {};
  for (const field of collection.fields) {
    if (field.required) entry[field.key] = defaultValue(field);
  }
  for (const key of collection.keyFields) {
    if (key === '_position') entry[key] = rows.length;
    else if (!Object.hasOwn(entry, key)) {
      const field = collection.fields.find(
        (candidate) => candidate.key === key,
      );
      if (field) entry[key] = defaultValue(field);
    }
  }
  if (
    collection.keyFields.length === 1 &&
    collection.keyFields[0] === 'key' &&
    collection.fields.some((field) => field.key === 'key')
  ) {
    entry.key = collection.key;
  }
  return entry;
}

function singletonCollection(
  collection: CatalogEditorCollection,
  rows: CatalogEditorEntry[],
): boolean {
  return (
    collection.keyFields.length === 1 &&
    collection.keyFields[0] === 'key' &&
    collection.fields.some((field) => field.key === 'key') &&
    rows.some((row) => row.key === collection.key)
  );
}

function withoutPosition(entry: CatalogEditorEntry): string {
  const { _position, ...rest } = entry;
  return JSON.stringify(rest);
}

export function CatalogEditor() {
  const [schema, setSchema] = useState<CatalogEditorSchema>();
  const [domainKey, setDomainKey] = useState('');
  const [collectionKey, setCollectionKey] = useState('');
  const [collections, setCollections] = useState<
    Record<string, CatalogEditorEntry[]>
  >({});
  const [selected, setSelected] = useState<CatalogEditorEntry | null>(null);
  const [form, setForm] = useState<CatalogEditorEntry>({});
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, JsonDraft>>({});
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingSchema, setLoadingSchema] = useState(true);
  const [schemaAttempt, setSchemaAttempt] = useState(0);
  const [loadingCollection, setLoadingCollection] = useState(false);

  const domain = schema?.domains.find(
    (candidate) => candidate.key === domainKey,
  );
  const collection = domain?.collections.find(
    (candidate) => candidate.key === collectionKey,
  );
  const dataKey = `${domainKey}/${collectionKey}`;
  const entries = collections[dataKey] ?? [];
  const isSingleton = collection
    ? singletonCollection(collection, entries)
    : false;
  const selectedKeys = new Set(
    selected && collection ? collection.keyFields : [],
  );
  const filteredEntries = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle || !collection || !schema) return entries;
    return entries.filter((entry) =>
      `${rowName(collection, entry, schema)} ${searchText(entry, collection.fields, schema)}`
        .toLocaleLowerCase()
        .includes(needle),
    );
  }, [collection, entries, schema, search]);

  useEffect(() => {
    let active = true;
    setLoadingSchema(true);
    setError('');
    api
      .get<CatalogEditorSchema>('/admin/game-data/catalog/schema')
      .then((next) => {
        if (!active) return;
        setSchema(next);
        const firstDomain = next.domains[0];
        setDomainKey(firstDomain?.key ?? '');
        setCollectionKey(firstDomain?.collections[0]?.key ?? '');
      })
      .catch((loadError) => active && setError(readError(loadError)))
      .finally(() => active && setLoadingSchema(false));
    return () => {
      active = false;
    };
  }, [schemaAttempt]);

  useEffect(() => {
    if (!schema || !domainKey || !collectionKey) return;
    const key = `${domainKey}/${collectionKey}`;
    if (Object.hasOwn(collections, key)) return;
    let active = true;
    setLoadingCollection(true);
    setError('');
    api
      .get<CatalogEditorEntry[]>(`/admin/game-data/catalog/${key}`)
      .then((rows) => {
        if (active) setCollections((current) => ({ ...current, [key]: rows }));
      })
      .catch((loadError) => active && setError(readError(loadError)))
      .finally(() => active && setLoadingCollection(false));
    return () => {
      active = false;
    };
  }, [schema, domainKey, collectionKey, collections]);

  async function refreshCollection(): Promise<CatalogEditorEntry[]> {
    const rows = await api.get<CatalogEditorEntry[]>(
      `/admin/game-data/catalog/${dataKey}`,
    );
    setCollections((current) => ({ ...current, [dataKey]: rows }));
    return rows;
  }

  function resetEditor(row: CatalogEditorEntry | null = null) {
    setSelected(row);
    setForm(
      row ? structuredClone(row) : emptyEntry(domain!, collection!, entries),
    );
    setJsonDrafts({});
    setError('');
  }

  function setValue(path: PathPart[], value: unknown) {
    setForm((current) => setAtPath(current, path, value) as CatalogEditorEntry);
  }

  function setJsonDraft(path: PathPart[], value: string) {
    const key = pathKey(path);
    setJsonDrafts((current) => ({ ...current, [key]: { path, value } }));
  }

  function formWithJsonDrafts(): CatalogEditorEntry {
    let next: unknown = structuredClone(form);
    for (const draft of Object.values(jsonDrafts)) {
      try {
        next = setAtPath(next, draft.path, JSON.parse(draft.value));
      } catch {
        throw new Error('JSON enthält einen ungültigen Wert.');
      }
    }
    return next as CatalogEditorEntry;
  }

  async function save() {
    if (!domain || !collection) return;
    setError('');
    let payload: CatalogEditorEntry;
    try {
      payload = formWithJsonDrafts();
    } catch (draftError) {
      setError(
        draftError instanceof Error
          ? draftError.message
          : readError(draftError),
      );
      return;
    }
    for (const field of collection.fields) {
      const validationError = requiredError(
        field,
        payload[field.key],
        Object.hasOwn(payload, field.key),
        field.label,
      );
      if (validationError) {
        setError(validationError);
        return;
      }
    }
    const identity = keyOf(collection, payload);
    if (selected && identity !== keyOf(collection, selected)) {
      setError('Der Eintragsschlüssel ist unveränderlich.');
      return;
    }
    setBusy(true);
    try {
      const path = `/admin/game-data/catalog/${dataKey}`;
      if (selected)
        await api.put(
          `${path}/${encodeURIComponent(keyOf(collection, selected))}`,
          payload,
        );
      else await api.post(path, payload);
      try {
        const rows = await refreshCollection();
        const next = selected
          ? (rows.find((row) => keyOf(collection, row) === identity) ?? null)
          : null;
        setSelected(next);
        setForm(
          next ? structuredClone(next) : emptyEntry(domain, collection, rows),
        );
        setJsonDrafts({});
      } catch (reloadError) {
        setError(
          `Gespeichert, aber die Liste konnte nicht aktualisiert werden: ${readError(reloadError)}`,
        );
      }
    } catch (saveError) {
      setError(readError(saveError));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!domain || !collection || !selected || isSingleton) return;
    if (!window.confirm('Diesen Eintrag löschen?')) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(
        `/admin/game-data/catalog/${dataKey}/${encodeURIComponent(keyOf(collection, selected))}`,
      );
      const rows = await refreshCollection();
      setSelected(null);
      setForm(emptyEntry(domain, collection, rows));
      setJsonDrafts({});
    } catch (deleteError) {
      setError(readError(deleteError));
    } finally {
      setBusy(false);
    }
  }

  async function reorder(entry: CatalogEditorEntry, delta: -1 | 1) {
    if (!domain || !collection) return;
    const index = entries.findIndex(
      (row) => keyOf(collection, row) === keyOf(collection, entry),
    );
    const destination = index + delta;
    if (index < 0 || destination < 0 || destination >= entries.length) return;
    const selectedKey = selected ? keyOf(collection, selected) : null;
    const selectedPositionValue = selected ? withoutPosition(selected) : null;
    const reordered = [...entries];
    [reordered[index], reordered[destination]] = [
      reordered[destination],
      reordered[index],
    ];
    setBusy(true);
    setError('');
    try {
      await api.put(`/admin/game-data/catalog/${dataKey}/order`, {
        keys: reordered.map((row) => keyOf(collection, row)),
      });
      const rows = await refreshCollection();
      if (selected) {
        const next = collection.keyFields.includes('_position')
          ? rows.find((row) => withoutPosition(row) === selectedPositionValue)
          : rows.find((row) => keyOf(collection, row) === selectedKey);
        setSelected(next ?? null);
      }
    } catch (orderError) {
      setError(readError(orderError));
    } finally {
      setBusy(false);
    }
  }

  function changeDomain(nextKey: string) {
    const nextDomain = schema?.domains.find(
      (candidate) => candidate.key === nextKey,
    );
    setDomainKey(nextKey);
    setCollectionKey(nextDomain?.collections[0]?.key ?? '');
    setSelected(null);
    setSearch('');
    setError('');
  }

  function changeCollection(nextKey: string) {
    setCollectionKey(nextKey);
    setSelected(null);
    setSearch('');
    setError('');
  }

  if (loadingSchema) return <p role="status">Katalogschema wird geladen …</p>;
  if (!schema)
    return (
      <section className="space-y-3">
        {error && <p role="alert">{error}</p>}
        <button
          type="button"
          className={button}
          onClick={() => setSchemaAttempt((current) => current + 1)}
        >
          Erneut laden
        </button>
      </section>
    );

  return (
    <section className="space-y-5" aria-label="DB-Katalog">
      <h2 className="text-xl font-semibold">Datenbankkatalog</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Bereich
          <select
            aria-label="Katalogbereich"
            className={input}
            value={domainKey}
            onChange={(event) => changeDomain(event.target.value)}
            disabled={busy}
          >
            {schema.domains.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Sammlung
          <select
            aria-label="Katalogsammlung"
            className={input}
            value={collectionKey}
            onChange={(event) => changeCollection(event.target.value)}
            disabled={busy}
          >
            {(domain?.collections ?? []).map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {domainKey === 'combat' &&
        collectionKey === 'modifiers' &&
        !loadingCollection && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="pb-2 text-left font-medium">
                Waffen- und Schildmodifikatoren (%)
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="p-2 text-left">
                    Waffe / Schild
                  </th>
                  {[
                    ...new Set(
                      entries.map((entry) => String(entry.shieldFamily)),
                    ),
                  ].map((shield) => (
                    <th scope="col" className="p-2" key={shield}>
                      {shield}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ...new Set(
                    entries.map((entry) => String(entry.weaponFamily)),
                  ),
                ].map((weapon) => (
                  <tr key={weapon}>
                    <th scope="row" className="p-2 text-left">
                      {weapon}
                    </th>
                    {[
                      ...new Set(
                        entries.map((entry) => String(entry.shieldFamily)),
                      ),
                    ].map((shield) => {
                      const entry = entries.find(
                        (row) =>
                          row.weaponFamily === weapon &&
                          row.shieldFamily === shield,
                      );
                      return (
                        <td className="p-1 text-center" key={shield}>
                          {entry ? (
                            <button
                              type="button"
                              className={button}
                              disabled={busy}
                              aria-label={`${weapon} gegen ${shield}: ${String(entry.modifier)}%`}
                              aria-pressed={
                                selected?.weaponFamily === weapon &&
                                selected?.shieldFamily === shield
                              }
                              onClick={() => resetEditor(entry)}
                            >
                              {String(entry.modifier)}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div className="grid gap-6 md:grid-cols-[minmax(14rem,1fr)_2fr]">
        <section
          aria-label="Katalogeinträge"
          className="max-h-[65vh] space-y-2 overflow-auto"
        >
          <label className="block text-sm">
            Suchen
            <input
              aria-label="Katalogeinträge suchen"
              className={input}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {!isSingleton && (
            <button
              type="button"
              className={button}
              disabled={busy || loadingCollection || !collection}
              onClick={() => resetEditor()}
            >
              Neu anlegen
            </button>
          )}
          {loadingCollection && <p role="status">Einträge werden geladen …</p>}
          {!loadingCollection &&
            filteredEntries.map((entry) => {
              const index = collection
                ? entries.findIndex(
                    (row) =>
                      keyOf(collection, row) === keyOf(collection, entry),
                  )
                : -1;
              const selectedRow =
                !!selected &&
                collection &&
                keyOf(collection, entry) === keyOf(collection, selected);
              return (
                <div
                  className="flex items-center gap-1"
                  key={collection ? keyOf(collection, entry) : index}
                >
                  <button
                    type="button"
                    disabled={busy}
                    className="min-w-0 flex-1 truncate rounded px-2 py-2 text-left text-sm hover:text-swu-accent aria-pressed:text-swu-accent"
                    aria-pressed={selectedRow}
                    onClick={() => resetEditor(entry)}
                  >
                    {collection && rowName(collection, entry, schema)}
                  </button>
                  <button
                    type="button"
                    className={button}
                    aria-label={`${collection ? rowName(collection, entry, schema) : 'Eintrag'} nach oben`}
                    disabled={
                      busy || collection?.orderable === false || index === 0
                    }
                    onClick={() =>
                      collection?.orderable !== false &&
                      collection &&
                      void reorder(entry, -1)
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={button}
                    aria-label={`${collection ? rowName(collection, entry, schema) : 'Eintrag'} nach unten`}
                    disabled={
                      busy ||
                      collection?.orderable === false ||
                      index === entries.length - 1
                    }
                    onClick={() =>
                      collection?.orderable !== false &&
                      collection &&
                      void reorder(entry, 1)
                    }
                  >
                    ↓
                  </button>
                </div>
              );
            })}
          {!loadingCollection && filteredEntries.length === 0 && (
            <p>Keine Einträge</p>
          )}
        </section>
        <fieldset
          disabled={busy || loadingCollection || !collection}
          className="min-w-0 space-y-4"
        >
          <legend className="font-medium">
            {selected && collection
              ? `Bearbeiten: ${rowName(collection, selected, schema)}`
              : `Neuer Eintrag – ${collection?.label ?? ''}`}
          </legend>
          {collection?.fields.map((field) => (
            <StructuredField
              key={field.key}
              field={field}
              path={[field.key]}
              value={form[field.key]}
              present={Object.hasOwn(form, field.key)}
              schema={schema}
              selectedKeys={selectedKeys}
              jsonDrafts={jsonDrafts}
              setJsonDraft={setJsonDraft}
              setValue={setValue}
            />
          ))}
          {collection?.keyFields.includes('_position') &&
            !Object.hasOwn(form, '_position') && (
              <p className="text-sm text-swu-muted">
                Position: {entries.length} (wird beim Anlegen gesetzt)
              </p>
            )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy || loadingCollection || !collection}
              onClick={() => void save()}
            >
              {selected ? 'Änderungen speichern' : 'Anlegen'}
            </button>
            {selected && !isSingleton && (
              <button
                type="button"
                className={button}
                disabled={busy || loadingCollection}
                onClick={() => void remove()}
              >
                Löschen
              </button>
            )}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
