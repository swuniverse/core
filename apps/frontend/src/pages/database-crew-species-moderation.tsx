import { useState } from 'react';
import type { CrewSpeciesModerationDto, CrewSpeciesSubmissionDto } from '@swuniverse/shared';
import { api } from '../services/api';
import { getErrorMessage } from '../lib/errors';
import { useAuthStore } from '../stores/auth.store';
import { CrewSpeciesPortraits } from './settings-crew-species-submissions';
import { NumberInput } from '../components/NumberInput';
import { t } from '../lib/i18n';

const FACTIONS = [
  ['REBEL_ALLIANCE', 'Rebellenallianz'],
  ['GALACTIC_EMPIRE', 'Galaktisches Imperium'],
] as const;

const factionNames = (factions: string[]) =>
  factions.map((key) => t(FACTIONS.find(([faction]) => faction === key)?.[1] ?? key)).join(', ');

const button = 'border border-swu-border bg-swu-bg px-2 py-1 text-xs text-swu-primary hover:border-swu-accent disabled:opacity-40';
const field = 'bg-swu-bg border border-swu-border rounded px-2 py-1 text-sm text-swu-primary';

/** STU database „Crew Moderation“: pending, accepted and rejected player species. */
export function CrewSpeciesModeration({ data }: { data: CrewSpeciesModerationDto }) {
  const [lists, setLists] = useState(data);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isAdmin = useAuthStore((state) => Boolean(state.user?.isAdmin));

  const run = async (action: () => Promise<CrewSpeciesModerationDto>) => {
    setBusy(true);
    setError('');
    try {
      setLists(await action());
    } catch (e: unknown) {
      setError(getErrorMessage(e, t('Die Crew-Spezies konnte nicht geändert werden.')));
    } finally {
      setBusy(false);
    }
  };

  const section = (title: string, entries: CrewSpeciesSubmissionDto[], pending: boolean) => (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
      {entries.length === 0 && <p className="text-xs text-swu-muted">{t('Keine Einträge')}</p>}
      {entries.map((entry) => (
        <ModerationEntry key={entry.id} entry={entry} pending={pending} isAdmin={isAdmin} busy={busy} run={run} />
      ))}
    </section>
  );

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {section(t('Wartet auf Freigabe'), lists.pending, true)}
      {section(t('Akzeptiert'), lists.accepted, false)}
      {section(t('Abgelehnt'), lists.rejected, false)}
    </div>
  );
}

function ModerationEntry({
  entry,
  pending,
  isAdmin,
  busy,
  run,
}: {
  entry: CrewSpeciesSubmissionDto;
  pending: boolean;
  isAdmin: boolean;
  busy: boolean;
  run: (action: () => Promise<CrewSpeciesModerationDto>) => Promise<void>;
}) {
  const [name, setName] = useState(entry.name);
  const [reason, setReason] = useState('');
  const [maleRatio, setMaleRatio] = useState(String(entry.maleRatio));
  const [chance, setChance] = useState(String(entry.chance));
  const [shared, setShared] = useState(entry.shared);
  const [factions, setFactions] = useState<string[]>(entry.factions);
  const editable = pending || isAdmin;

  return (
    <article aria-label={entry.name} className="space-y-2 border border-swu-border bg-black/30 p-2 text-sm">
      <div className="text-swu-text">
        <strong className="text-swu-primary">{entry.name}</strong>{' '}{t('von {{creatorName}}', { creatorName: entry.creatorName ?? t('Niemand') })}
        {entry.creatorId !== null && ` (${entry.creatorId})`}{' '}{t('· Männeranteil {{maleRatio}} % · Zufallsrate {{chance}} · {{value}} · {{factions}}', { maleRatio: entry.maleRatio, chance: entry.chance, value: entry.shared ? t('geteilt') : t('privat'), factions: factionNames(entry.factions) })}
      </div>
      {entry.rejectionReason && <p className="text-xs text-swu-muted">{t('Begründung: {{rejectionReason}}', { rejectionReason: entry.rejectionReason })}</p>}
      <CrewSpeciesPortraits graphics={entry.graphics} maleRatio={entry.maleRatio} />
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-swu-muted">
            {t('Name')}
            <input aria-label={t('Name von {{name}}', { name: entry.name })} value={name} onChange={(e) => setName(e.target.value)} className={`${field} block`} />
          </label>
          {isAdmin && (
            <>
              <label className="text-xs text-swu-muted">
                {t('Männeranteil')}
                <NumberInput min={0} max={100} value={maleRatio} onChange={(e) => setMaleRatio(e.target.value)} className={`${field} block w-20`} />
              </label>
              <label className="text-xs text-swu-muted">
                {t('Zufallsrate')}
                <NumberInput min={1} max={100} value={chance} onChange={(e) => setChance(e.target.value)} className={`${field} block w-20`} />
              </label>
              <label className="text-xs text-swu-muted">
                <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{' '}{t('geteilt')}
              </label>
              {FACTIONS.map(([key, label]) => (
                <label key={key} className="text-xs text-swu-muted">
                  <input
                    type="checkbox"
                    checked={factions.includes(key)}
                    onChange={(e) => setFactions((current) => (e.target.checked ? [...current, key] : current.filter((f) => f !== key)))}
                  />{' '}
                  {label}
                </label>
              ))}
            </>
          )}
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() =>
              void run(() =>
                api.patch(`/database/crew-species-moderation/${entry.id}`, { name, maleRatio, chance, shared, factions }),
              )
            }
          >
            {t('Speichern')}
          </button>
        </div>
      )}
      {pending && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-swu-muted">
            {t('Ablehnungsgrund')}
            <textarea
              aria-label={t('Ablehnungsgrund für {{name}}', { name: entry.name })}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={`${field} block w-72`}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => void run(() => api.post(`/database/crew-species-moderation/${entry.id}/decision`, { decision: 'accept' }))}
          >
            {t('Akzeptieren')}
          </button>
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() =>
              void run(() => api.post(`/database/crew-species-moderation/${entry.id}/decision`, { decision: 'reject', reason }))
            }
          >
            {t('Ablehnen')}
          </button>
        </div>
      )}
    </article>
  );
}
