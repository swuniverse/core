import { useState } from 'react';
import type { CrewSpeciesModerationDto, CrewSpeciesSubmissionDto } from '@swuniverse/shared';
import { api } from '../services/api';
import { getErrorMessage } from '../lib/errors';
import { useAuthStore } from '../stores/auth.store';
import { CrewSpeciesPortraits } from './settings-crew-species-submissions';
import { NumberInput } from '../components/NumberInput';

const FACTIONS = [
  ['REBEL_ALLIANCE', 'Rebellenallianz'],
  ['GALACTIC_EMPIRE', 'Galaktisches Imperium'],
] as const;

const factionNames = (factions: string[]) =>
  factions.map((key) => FACTIONS.find(([faction]) => faction === key)?.[1] ?? key).join(', ');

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
      setError(getErrorMessage(e, 'Die Crew-Spezies konnte nicht geändert werden.'));
    } finally {
      setBusy(false);
    }
  };

  const section = (title: string, entries: CrewSpeciesSubmissionDto[], pending: boolean) => (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
      {entries.length === 0 && <p className="text-xs text-swu-muted">Keine Einträge</p>}
      {entries.map((entry) => (
        <ModerationEntry key={entry.id} entry={entry} pending={pending} isAdmin={isAdmin} busy={busy} run={run} />
      ))}
    </section>
  );

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {section('Wartet auf Freigabe', lists.pending, true)}
      {section('Akzeptiert', lists.accepted, false)}
      {section('Abgelehnt', lists.rejected, false)}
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
        <strong className="text-swu-primary">{entry.name}</strong> von {entry.creatorName ?? 'Niemand'}
        {entry.creatorId !== null && ` (${entry.creatorId})`} · Männeranteil {entry.maleRatio} % · Zufallsrate{' '}
        {entry.chance} · {entry.shared ? 'geteilt' : 'privat'} · {factionNames(entry.factions)}
      </div>
      {entry.rejectionReason && <p className="text-xs text-swu-muted">Begründung: {entry.rejectionReason}</p>}
      <CrewSpeciesPortraits graphics={entry.graphics} maleRatio={entry.maleRatio} />
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-swu-muted">
            Name
            <input aria-label={`Name von ${entry.name}`} value={name} onChange={(e) => setName(e.target.value)} className={`${field} block`} />
          </label>
          {isAdmin && (
            <>
              <label className="text-xs text-swu-muted">
                Männeranteil
                <NumberInput min={0} max={100} value={maleRatio} onChange={(e) => setMaleRatio(e.target.value)} className={`${field} block w-20`} />
              </label>
              <label className="text-xs text-swu-muted">
                Zufallsrate
                <NumberInput min={1} max={100} value={chance} onChange={(e) => setChance(e.target.value)} className={`${field} block w-20`} />
              </label>
              <label className="text-xs text-swu-muted">
                <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> geteilt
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
            Speichern
          </button>
        </div>
      )}
      {pending && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-swu-muted">
            Ablehnungsgrund
            <textarea
              aria-label={`Ablehnungsgrund für ${entry.name}`}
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
            Akzeptieren
          </button>
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() =>
              void run(() => api.post(`/database/crew-species-moderation/${entry.id}/decision`, { decision: 'reject', reason }))
            }
          >
            Ablehnen
          </button>
        </div>
      )}
    </article>
  );
}
