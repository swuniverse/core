import { useCallback, useEffect, useState } from 'react';
import type { DatabaseCrewmanDetailsDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';
import { CrewLocation } from './CrewLocation';
import { CrewRankPips } from './CrewRankPips';
import { CrewSkillRadar } from './CrewSkillRadar';

// STU `divhead` / `th` look.
const HEAD = 'bg-swu-surface px-2 py-1 text-center font-bold text-swu-primary';
const HEAD_ROW = 'bg-swu-surface/60 text-swu-primary';
const ROW = 'border-t border-swu-border/60';
const LABEL = 'w-32 p-1 text-swu-muted';
const PLACE_HEADINGS: Record<string, string> = {
  COLONY: 'Kolonie',
  SHIP: 'Schiff',
  STATION: 'Station',
  TRADE_POST: 'Handelsposten',
  ESCAPE_POD: 'Rettungskapsel',
};

/**
 * STU `crewmanDetails.twig` (`SHOW_CREWMAN_DETAILS&id=`): one own crew member wherever it serves, with
 * rename, promotion, location, position expertise, skill profile and experience log.
 */
export function CrewmanDetails({
  crewId,
  version = '',
  onChange,
}: {
  crewId: number;
  /** Changes whenever the member changes elsewhere, so an open view reloads. */
  version?: string;
  /** After a rename or promotion, so lists showing the member can reload. */
  onChange?: () => void;
}) {
  const [details, setDetails] = useState<DatabaseCrewmanDetailsDto | null>(null);
  const [name, setName] = useState('');
  const [countInput, setCountInput] = useState('5');
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const setError = useToastSetter('error');
  const setNotice = useToastSetter('info');

  const show = useCallback((next: DatabaseCrewmanDetailsDto) => {
    setDetails(next);
    setName(next.member.name);
  }, []);

  useEffect(() => {
    api
      .get<DatabaseCrewmanDetailsDto>(`/database/crew/${crewId}?count=${count}`)
      .then(show)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Crewdetails konnten nicht geladen werden'));
  }, [crewId, count, version, setError, show]);

  const act = async (request: Promise<DatabaseCrewmanDetailsDto>, success: string, failure: string) => {
    setBusy(true);
    try {
      show(await request);
      setNotice(success);
      onChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
    } finally {
      setBusy(false);
    }
  };

  if (!details) return null;
  const { member } = details;
  const best = details.skills.length > 1 ? Math.max(...details.skills.map((skill) => skill.expertise)) : null;
  const rename = () =>
    void act(api.patch(`/database/crew/${crewId}/name`, { name }), 'Der Crewmanname wurde geändert', 'Crewmitglied konnte nicht umbenannt werden');
  const promote = (label: string) =>
    void act(api.post(`/database/crew/${crewId}/promote`, {}), `${member.name} wurde zum ${label} befördert`, 'Crewmitglied konnte nicht befördert werden');
  const rows = 3 + (member.promotion ? 1 : 0);
  return (
    <div className="grid gap-3 text-sm">
      <section className="border border-swu-border">
        <h3 className={HEAD}>{member.name}</h3>
        <table className="w-full">
          <tbody>
            <tr className={ROW}>
              <td rowSpan={rows} className="w-[60px] p-1 text-center align-middle">
                {member.portraitUrl && <img src={member.portraitUrl} width={51} height={52} alt={`${member.speciesLabel} ${member.name}`} className="inline-block" />}
              </td>
              <td className={LABEL}>Rang</td>
              <td className="p-1">
                <div>{member.rankLabel}</div>
                <CrewRankPips rank={member.rank} />
                <div className="text-xs text-swu-muted">
                  {details.nextRank
                    ? `Noch ${details.nextRank.missingExpertise.toLocaleString('de-DE')} Expertise bis ${details.nextRank.label}`
                    : 'Höchster Rang'}
                </div>
              </td>
            </tr>
            <tr className={ROW}>
              <td className={LABEL}>Spezies</td>
              <td className="p-1">
                {member.speciesLabel} · {member.genderLabel}
              </td>
            </tr>
            <tr className={ROW}>
              <td className={LABEL}>Name</td>
              <td className="p-1">
                <form
                  className="flex gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    rename();
                  }}
                >
                  <input
                    aria-label="Name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="w-48 min-w-0 border border-swu-border bg-swu-bg px-1"
                  />
                  <button type="submit" disabled={busy} className="border border-swu-border px-2 hover:text-swu-accent">
                    Umbenennen
                  </button>
                </form>
              </td>
            </tr>
            {member.promotion && (
              <tr className={ROW}>
                <td className={LABEL}>Beförderung</td>
                <td className="p-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => member.promotion && promote(member.promotion.label)}
                    className="border border-swu-primary px-2 text-swu-primary hover:text-swu-accent"
                  >
                    Zu {member.promotion.label} befördern
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="border border-swu-border">
        <h3 className={HEAD}>{PLACE_HEADINGS[member.location?.type ?? ''] ?? 'Einsatzort'}</h3>
        <div className="p-1">
          <CrewLocation member={member} />
        </div>
      </section>

      <section className="border border-swu-border">
        <h3 className={HEAD}>Positionsexpertise</h3>
        <div className="grid md:grid-cols-[1fr_auto]">
          <table className="w-full text-left">
            <thead>
              <tr className={HEAD_ROW}>
                <th className="p-1">Position</th>
                <th className="p-1">Rang</th>
                <th className="p-1">Expertise</th>
              </tr>
            </thead>
            <tbody>
              {details.skills.length === 0 && (
                <tr>
                  <td colSpan={3} className="p-1 italic text-swu-muted">
                    Keine Positionsexpertise vorhanden
                  </td>
                </tr>
              )}
              {details.skills.map((skill) => (
                <tr key={skill.position} className={`${ROW} ${skill.expertise === best ? 'font-bold' : ''}`}>
                  <td className="p-1">{skill.positionLabel}</td>
                  <td className="p-1">
                    <div>{skill.rankLabel}</div>
                    <CrewRankPips rank={skill.rank} />
                  </td>
                  <td className="p-1">
                    <span className="text-swu-accent">{skill.expertise.toLocaleString('de-DE')}</span>
                    <br />
                    <small className="font-normal text-swu-muted">
                      {skill.next
                        ? `Noch ${skill.next.missingExpertise.toLocaleString('de-DE')} XP bis ${skill.next.label}`
                        : 'Maximalrang erreicht'}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <figure className="grid content-start justify-items-center border-swu-border md:border-l">
            <figcaption className={`${HEAD_ROW} w-full p-1 text-center font-bold`}>Fähigkeitsprofil</figcaption>
            <div className="w-[300px] max-w-full p-2">
              <CrewSkillRadar profile={details.profile} />
            </div>
          </figure>
        </div>
      </section>

      <section className="border border-swu-border">
        <h3 className={HEAD}>Erfahrungsprotokoll</h3>
        <form
          className="flex items-center gap-1 p-1"
          onSubmit={(event) => {
            event.preventDefault();
            setCount(Number(countInput) || 5);
          }}
        >
          <input
            aria-label="Anzahl Einträge"
            value={countInput}
            onChange={(event) => setCountInput(event.target.value)}
            className="w-12 border border-swu-border bg-swu-bg px-1"
          />
          <button type="submit" className="border border-swu-border px-2 hover:text-swu-accent">
            Aktualisieren
          </button>
        </form>
        <table className="w-full text-left">
          <thead>
            <tr className={HEAD_ROW}>
              <th className="p-1">Position</th>
              <th className="p-1">Eintrag</th>
              <th className="p-1 text-right">Datum</th>
            </tr>
          </thead>
          <tbody>
            {details.log.length === 0 && (
              <tr>
                <td colSpan={3} className="p-1 italic text-swu-muted">
                  Keine Einträge vorhanden
                </td>
              </tr>
            )}
            {details.log.map((entry) => (
              <tr key={entry.id} className="align-top odd:bg-black/20 even:bg-black/40">
                <td className="whitespace-nowrap p-1">{entry.positionLabel ?? '–'}</td>
                <td className="p-1">
                  {entry.promotion && <div className="text-green-500">{entry.promotion}</div>}
                  {entry.description}
                </td>
                <td className="whitespace-nowrap p-1 text-right text-swu-muted">{new Date(entry.createdAt).toLocaleString('de-DE')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
