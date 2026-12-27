import { useEffect, useState } from 'react';
import type { CrewSpeciesSubmissionDto } from '@swuniverse/shared';
import { api } from '../services/api';
import { getErrorMessage } from '../lib/errors';
import { NumberInput } from '../components/NumberInput';
import { t } from '../lib/i18n';

/** STU crew image types 1–6. */
const positions = () => [t('Kommandoposten'), t('Taktik'), t('Wissenschaft'), t('Technik'), t('Navigation'), t('Crewman')];
const SHORT = ['KOM', 'TAK', 'WIS', 'TEC', 'NAV', 'CRW'];
const allGenders = () => [
  ['m', t('Männlich')],
  ['w', t('Weiblich')],
] as const;
const STATUS = { get PENDING() { return t('Wartet auf Freigabe'); }, get ACCEPTED() { return t('Akzeptiert'); }, get REJECTED() { return t('Abgelehnt'); } } as const;
const button = 'border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary hover:border-swu-accent disabled:opacity-40';
const field = 'bg-swu-bg border border-swu-border rounded px-2 py-1 text-sm text-swu-primary';

const genders = (maleRatio: number) => allGenders().filter(([key]) => (key === 'm' ? maleRatio > 0 : maleRatio < 100));

/** Portrait rows per gender (STU crew race graphics), from `data:` URLs or public URLs by key. */
export function CrewSpeciesPortraits({ graphics, maleRatio }: { graphics: Record<string, string>; maleRatio: number }) {
  return (
    <div className="space-y-1 text-xs text-swu-muted">
      {genders(maleRatio).map(([gender, label]) => (
        <div key={gender} className="flex items-center gap-1">
          <span className="w-16">{label}</span>
          {positions().map((position, index) => {
            const src = graphics[`${gender}${index + 1}`];
            return src ? (
              <img key={position} src={src} width={51} height={52} alt={`${position} ${label}`} title={`${position} ${label}`} />
            ) : (
              <span key={position} className="inline-block h-[52px] w-[51px] border border-dashed border-swu-border" title={t('{{position}} {{label}} fehlt', { position, label })} />
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** STU „Meine Crew-Rassen“: own submissions with status, resubmission and release to more factions. */
export function CrewSpeciesSubmissionsSection() {
  const [own, setOwn] = useState<CrewSpeciesSubmissionDto[]>([]);
  const [editing, setEditing] = useState<CrewSpeciesSubmissionDto | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get<CrewSpeciesSubmissionDto[]>('/user/crew-species-submissions')
      .then((result) => active && setOwn(result))
      .catch((e: unknown) => active && setError(getErrorMessage(e, t('Eigene Crew-Spezies konnten nicht geladen werden.'))));
    return () => {
      active = false;
    };
  }, []);

  const run = async (action: () => Promise<CrewSpeciesSubmissionDto[]>, done: string) => {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      setOwn(await action());
      setEditing(null);
      setMessage(done);
    } catch (e: unknown) {
      setError(getErrorMessage(e, t('Die Crew-Spezies konnte nicht gespeichert werden.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-2">
      <h3 className="text-xs font-bold text-swu-primary">{t('Meine Crew-Spezies')}</h3>
      {own.length === 0 && <p className="text-xs text-swu-muted">{t('Noch keine eigenen Crew-Spezies')}</p>}
      {own.map((entry) => (
        <article key={entry.id} aria-label={entry.name} className="space-y-1 border border-swu-border p-2 text-sm">
          <div className="text-swu-text">
            <strong className="text-swu-primary">{entry.name}</strong>{' '}{t('· {{value}} · Männeranteil {{maleRatio}} % · Zufallsrate {{chance}} · {{value2}}', { value: STATUS[entry.status], maleRatio: entry.maleRatio, chance: entry.chance, value2: entry.shared ? t('geteilt') : t('privat') })}
          </div>
          {entry.rejectionReason && <p className="text-xs text-swu-muted">{t('Begründung: {{rejectionReason}}', { rejectionReason: entry.rejectionReason })}</p>}
          <CrewSpeciesPortraits graphics={entry.graphics} maleRatio={entry.maleRatio} />
          {entry.status === 'REJECTED' && (
            <button type="button" className={button} disabled={busy} onClick={() => setEditing(entry)}>
              {t('Überarbeiten')}
            </button>
          )}
          {entry.status === 'ACCEPTED' && !(entry.shared && entry.factions.length > 1) && (
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    api.patch(`/user/crew-species-submissions/${entry.id}/distribution`, {
                      shared: true,
                      factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'],
                    }),
                  t('Die Freigaben der Crew-Spezies wurden aktualisiert'),
                )
              }
            >
              {t('Für alle Fraktionen freigeben')}
            </button>
          )}
        </article>
      ))}
      {editing === null ? (
        <button type="button" className={button} disabled={busy} onClick={() => setEditing('new')}>
          {t('Neue Crew-Spezies einreichen')}
        </button>
      ) : (
        <SubmissionForm
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? null : editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(form) =>
            void run(
              () =>
                api.postForm(
                  editing === 'new'
                    ? '/user/crew-species-submissions'
                    : `/user/crew-species-submissions/${editing.id}/resubmit`,
                  form,
                ),
              editing === 'new'
                ? t('Die Crew-Spezies wurde zur Freigabe eingereicht')
                : t('Die Crew-Spezies wurde erneut zur Freigabe eingereicht'),
            )
          }
        />
      )}
      {message && <p role="status" className="text-xs text-green-300">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </div>
  );
}

function SubmissionForm({
  initial,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: CrewSpeciesSubmissionDto | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (form: FormData) => void;
}) {
  const [maleRatio, setMaleRatio] = useState(String(initial?.maleRatio ?? 50));
  const [shared, setShared] = useState(initial?.shared ?? false);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const ratio = Number(maleRatio);
  const shownGenders = genders(Number.isFinite(ratio) ? ratio : 50);
  const shown = { ...(initial?.graphics ?? {}), ...previews };
  const keys = shownGenders.flatMap(([gender]) => positions().map((_, index) => `${gender}${index + 1}`));

  const choose = (key: string, file: File | undefined) => {
    if (!file) return;
    setFiles((current) => ({ ...current, [key]: file }));
    const reader = new FileReader();
    reader.onload = () => setPreviews((current) => ({ ...current, [key]: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('shared', shared ? '1' : '0');
    // Only chosen files are sent; untouched tiles keep stored portraits on resubmission.
    for (const key of keys) form.delete(key);
    for (const key of keys) if (files[key]) form.set(key, files[key]);
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-2 border border-swu-border p-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <label className="text-xs text-swu-muted">
          {t('Name')}
          <input name="name" required maxLength={255} defaultValue={initial?.name ?? ''} className={`${field} block`} />
        </label>
        <label className="text-xs text-swu-muted">
          {t('Männeranteil (%)')}
          <NumberInput
            name="maleRatio"
            min={0}
            max={100}
            value={maleRatio}
            onChange={(e) => setMaleRatio(e.target.value)}
            className={`${field} block w-20`}
          />
        </label>
        <label className="text-xs text-swu-muted">
          {t('Zufallsrate')}
          <NumberInput name="chance" min={1} max={100} defaultValue={initial?.chance ?? 10} className={`${field} block w-20`} />
        </label>
        <label className="text-xs text-swu-muted">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{' '}{t('Mit anderen Spielern teilen')}
        </label>
        {shared &&
          [
            ['REBEL_ALLIANCE', t('Rebellenallianz')],
            ['GALACTIC_EMPIRE', t('Galaktisches Imperium')],
          ].map(([key, label]) => (
            <label key={key} className="text-xs text-swu-muted">
              <input type="checkbox" name="factions" value={key} defaultChecked={initial?.factions.includes(key)} /> {label}
            </label>
          ))}
      </div>
      <p className="text-xs text-swu-muted">
        {t('Kachel anklicken, um ein Bild zu wählen: PNG, 51×52 Pixel, höchstens 10 KB.')}
        {initial && ` ${t('Nicht neu gewählte Bilder bleiben erhalten.')}`}
      </p>
      {shownGenders.map(([gender, label]) => (
        <div key={gender} className="flex items-center gap-1 text-xs text-swu-muted">
          <span className="w-16">{label}</span>
          {positions().map((position, index) => {
            const key = `${gender}${index + 1}`;
            return (
              <label
                key={key}
                title={`${position} ${label}`}
                className="flex h-[52px] w-[51px] cursor-pointer items-center justify-center border border-dashed border-swu-border text-center text-[10px] leading-tight hover:border-swu-accent focus-within:border-swu-accent"
              >
                {shown[key] ? (
                  <img src={shown[key]} width={51} height={52} alt={t('Vorschau {{position}} {{label}}', { position, label })} />
                ) : (
                  <span>
                    +<br />
                    {SHORT[index]}
                  </span>
                )}
                <input
                  type="file"
                  accept="image/png"
                  aria-label={`${position} ${label}`}
                  className="sr-only"
                  onChange={(event) => choose(key, event.target.files?.[0])}
                />
              </label>
            );
          })}
        </div>
      ))}
      <p className="text-xs text-swu-muted">
        {t('{{total}}/{{total2}} Bilder gewählt', { total: keys.filter((key) => shown[key]).length, total2: keys.length })}
      </p>
      <div className="flex gap-2">
        <button type="submit" className={button} disabled={busy}>
          {initial ? t('Erneut einreichen') : t('Einreichen')}
        </button>
        <button type="button" className={button} onClick={onCancel}>
          {t('Abbrechen')}
        </button>
      </div>
    </form>
  );
}
