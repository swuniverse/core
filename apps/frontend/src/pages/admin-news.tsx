import { useEffect, useState } from 'react';
import { BbCodeText } from '../components/BbCodeText';
import { PageHeader } from '../components/PageHeader';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';

interface AdminNews {
  id: number;
  title: string;
  text: string;
  links: string[];
  isChangelog: boolean;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
}

interface NewsForm {
  title: string;
  text: string;
  links: string;
  isChangelog: boolean;
}

const EMPTY_FORM: NewsForm = { title: '', text: '', links: '', isChangelog: false };
const inputClass = 'mt-1 w-full border border-swu-border bg-swu-bg p-2 text-swu-text';
const buttonClass = 'border border-swu-primary px-3 py-1 text-swu-primary disabled:opacity-50';
const headingClass = 'text-sm font-bold uppercase tracking-wider text-swu-muted';

const formatDate = (value: string) => new Date(value).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

export function AdminNewsPage() {
  const [news, setNews] = useState<AdminNews[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<NewsForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useActionResult();

  async function load() {
    try {
      setNews(await api.get<AdminNews[]>('/news/admin'));
    } catch (reason) {
      setError(getErrorMessage(reason, 'News konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function startEdit(item: AdminNews) {
    setEditingId(item.id);
    setForm({ title: item.title, text: item.text, links: item.links.join('\n'), isChangelog: item.isChangelog });
    setError(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    const body = {
      title: form.title.trim(),
      text: form.text,
      links: form.links.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      isChangelog: form.isChangelog,
    };
    try {
      if (editingId === null) {
        await api.post('/news', body);
        result.show(['News veröffentlicht.']);
      } else {
        await api.patch(`/news/${editingId}`, body);
        result.show(['News gespeichert.']);
      }
      resetForm();
      await load();
    } catch (reason) {
      setError(getErrorMessage(reason, 'News konnte nicht gespeichert werden.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: AdminNews) {
    if (!window.confirm(`News „${item.title}“ endgültig löschen?`)) return;
    setError(null);
    try {
      await api.delete(`/news/${item.id}`);
      setNews((current) => current.filter((entry) => entry.id !== item.id));
      if (editingId === item.id) resetForm();
      result.show(['News gelöscht.']);
    } catch (reason) {
      setError(getErrorMessage(reason, 'News konnte nicht gelöscht werden.'));
    }
  }

  const valid = form.title.trim().length > 0 && form.title.trim().length <= 255 && form.text.trim().length > 0;

  return (
    <main className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'News' }]} />
      <ActionResult messages={result.messages} onClose={result.clear} />
      {error && <p role="alert" className="border border-swu-negative px-3 py-2 text-sm text-swu-negative">{error}</p>}

      <section
        aria-label={editingId === null ? 'News erstellen' : 'News bearbeiten'}
        className="grid gap-4 border border-swu-border bg-swu-surface/70 p-4 lg:grid-cols-2"
      >
        <div className="space-y-3">
          <h2 className={headingClass}>{editingId === null ? 'News erstellen' : 'News bearbeiten'}</h2>
          <label className="block text-xs text-swu-muted">
            Titel
            <input className={inputClass} maxLength={255} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </label>
          <label className="block text-xs text-swu-muted">
            Text mit BBCode
            <textarea className={`${inputClass} min-h-40`} value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} />
          </label>
          <label className="block text-xs text-swu-muted">
            Links (einer pro Zeile)
            <textarea className={`${inputClass} min-h-20`} value={form.links} onChange={(event) => setForm({ ...form, links: event.target.value })} />
          </label>
          <label className="flex gap-2 text-xs text-swu-muted">
            <input type="checkbox" checked={form.isChangelog} onChange={(event) => setForm({ ...form, isChangelog: event.target.checked })} /> Changelog
          </label>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={busy || !valid} onClick={() => void save()}>
              {editingId === null ? 'Veröffentlichen' : 'Speichern'}
            </button>
            {editingId !== null && (
              <button type="button" className="border border-swu-border px-3 py-1 text-swu-muted" onClick={resetForm}>
                Abbrechen
              </button>
            )}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-xs font-bold text-swu-primary">Vorschau</h2>
          <div className="min-h-40 border border-swu-border bg-swu-bg p-3 text-sm">
            <p className="mb-2 font-bold">{form.title || 'Titel'}</p>
            <BbCodeText text={form.text} />
          </div>
        </div>
      </section>

      <section aria-label="Veröffentlichte News" className="space-y-2 border border-swu-border bg-swu-surface/70 p-4">
        <h2 className={headingClass}>Veröffentlichte News</h2>
        {loading ? (
          <p className="text-sm text-swu-muted">Lade News …</p>
        ) : news.length === 0 ? (
          <p className="text-sm text-swu-muted">Noch keine News vorhanden.</p>
        ) : (
          <ul className="divide-y divide-swu-border">
            {news.map((item) => (
              <li key={item.id} className={`flex flex-wrap items-center gap-3 py-2 ${editingId === item.id ? 'bg-swu-accent/10' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-swu-text">
                    {item.title}
                    {item.isChangelog && <span className="ml-2 border border-swu-primary px-1 text-xs text-swu-primary">Changelog</span>}
                  </p>
                  <p className="text-xs text-swu-muted">
                    {formatDate(item.createdAt)}
                    {item.authorName && ` · ${item.authorName}`}
                    {item.updatedAt !== item.createdAt && ` · bearbeitet ${formatDate(item.updatedAt)}`}
                  </p>
                </div>
                <button type="button" className={buttonClass} aria-label={`${item.title} bearbeiten`} onClick={() => startEdit(item)}>
                  Bearbeiten
                </button>
                <button
                  type="button"
                  className="border border-swu-negative px-3 py-1 text-swu-negative"
                  aria-label={`${item.title} löschen`}
                  onClick={() => void remove(item)}
                >
                  Löschen
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
