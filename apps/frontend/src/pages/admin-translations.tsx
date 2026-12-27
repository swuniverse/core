import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CatalogTranslationDto } from '@swuniverse/shared';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { PageHeader } from '../components/PageHeader';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';

const PATH = '/admin/game-data/translations/en';
const PAGE_SIZE = 50;
const inputClass = 'border border-swu-border bg-swu-bg p-2 text-swu-text';
const buttonClass = 'border border-swu-primary px-3 py-1 text-swu-primary disabled:opacity-50';

export function AdminTranslationsPage() {
  const [rows, setRows] = useState<CatalogTranslationDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const result = useActionResult();
  const query = useDeferredValue(search.trim().toLocaleLowerCase('de'));

  useEffect(() => {
    api.get<CatalogTranslationDto[]>(PATH).then(setRows, (reason) =>
      setError(getErrorMessage(reason, 'Übersetzungen konnten nicht geladen werden.')),
    );
  }, []);

  useEffect(() => setShown(PAGE_SIZE), [query, area, onlyMissing]);

  const areas = useMemo(() => [...new Set((rows ?? []).map((row) => row.area))], [rows]);
  const missing = (rows ?? []).filter((row) => row.text === null).length;
  const found = useMemo(
    () =>
      (rows ?? []).filter(
        (row) =>
          (!area || row.area === area) &&
          (!onlyMissing || row.text === null) &&
          (!query || `${row.source}\n${row.text ?? ''}`.toLocaleLowerCase('de').includes(query)),
      ),
    [rows, area, onlyMissing, query],
  );

  async function save(source: string, text: string) {
    setError(null);
    try {
      const saved = await api.put<CatalogTranslationDto>(PATH, { source, text });
      setRows((current) => current?.map((row) => (row.source === source ? saved : row)) ?? null);
      result.show([saved.text === null ? 'Übersetzung entfernt.' : 'Übersetzung gespeichert.']);
    } catch (reason) {
      setError(getErrorMessage(reason, 'Übersetzung konnte nicht gespeichert werden.'));
    }
  }

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Übersetzungen' }]} />
      <p className="text-sm text-swu-muted">
        Englische Namen und Beschreibungen der Spieldaten. Fehlt eine Übersetzung, sehen Spieler den deutschen Text.
        Wer in den Spieldaten einen deutschen Text ändert, muss ihn hier neu übersetzen.
      </p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          Suche
          <input type="search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          Bereich
          <select className={inputClass} value={area} onChange={(event) => setArea(event.target.value)}>
            <option value="">Alle</option>
            {areas.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 py-2">
          <input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} />
          Nur fehlende ({missing})
        </label>
      </div>
      <ActionResult messages={result.messages} onClose={result.clear} />
      {error && <p role="alert" className="border border-swu-negative px-3 py-2 text-sm text-swu-negative">{error}</p>}
      {!rows && !error && <p className="text-sm text-swu-muted">Lade Übersetzungen …</p>}
      {rows && <p className="text-xs text-swu-muted">{found.length} von {rows.length} Texten</p>}
      <ul className="space-y-2">
        {found.slice(0, shown).map((row) => (
          <TranslationRow key={row.source} row={row} onSave={save} />
        ))}
      </ul>
      {found.length > shown && (
        <button type="button" className={buttonClass} onClick={() => setShown(shown + PAGE_SIZE)}>
          Weitere anzeigen
        </button>
      )}
    </main>
  );
}

function TranslationRow({ row, onSave }: { row: CatalogTranslationDto; onSave: (source: string, text: string) => Promise<void> }) {
  const [text, setText] = useState(row.text ?? '');
  const [busy, setBusy] = useState(false);
  const changed = text.trim() !== (row.text ?? '');

  return (
    <li className="border border-swu-border bg-black/20 p-3 text-sm">
      <form
        className="grid gap-3 md:grid-cols-[1fr_1fr_auto]"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          await onSave(row.source, text);
          setBusy(false);
        }}
      >
        <div>
          <p className="whitespace-pre-line text-swu-text">{row.source}</p>
          <p className="mt-1 text-xs text-swu-muted">
            {row.area}
            {row.text === null && <span className="ml-2 text-amber-400">fehlt</span>}
          </p>
        </div>
        <textarea
          aria-label={`Englisch für ${row.source}`}
          lang="en"
          rows={Math.min(6, Math.ceil(Math.max(row.source.length, text.length) / 60) || 1)}
          className={inputClass}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={`${buttonClass} self-start`} disabled={busy || !changed}>
          Speichern
        </button>
      </form>
    </li>
  );
}
