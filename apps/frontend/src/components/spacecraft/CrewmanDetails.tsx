import { useEffect, useState } from 'react';
import type { SpacecraftCrewmanDetailsDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToastSetter } from '../Toast';

/** STU `crewmanDetails.twig`: skills, next rank and the experience log of one own crew member. */
export function CrewmanDetails({
  shipId,
  crewId,
  version,
}: {
  shipId: number;
  crewId: number;
  /** Changes whenever the member changes, so an open view reloads. */
  version: string;
}) {
  const [details, setDetails] = useState<SpacecraftCrewmanDetailsDto | null>(null);
  const [countInput, setCountInput] = useState('5');
  const [count, setCount] = useState(5);
  const setError = useToastSetter('error');

  useEffect(() => {
    api
      .get<SpacecraftCrewmanDetailsDto>(`/spacecraft/${shipId}/crew/${crewId}/details?count=${count}`)
      .then(setDetails)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Crewdetails konnten nicht geladen werden'),
      );
  }, [shipId, crewId, count, version, setError]);

  if (!details) return null;
  return (
    <div className="grid gap-2 border border-swu-border p-2">
      <div>
        Rang: {details.member.rankLabel}
        {details.nextRank
          ? ` · Noch ${details.nextRank.missingExpertise.toLocaleString('de-DE')} Expertise bis ${details.nextRank.label}`
          : ' · Höchster Rang'}
      </div>
      <table className="w-full text-left">
        <caption className="text-left font-bold text-swu-primary">Positionsexpertise</caption>
        <thead>
          <tr>
            <th>Position</th>
            <th>Rang</th>
            <th>Expertise</th>
          </tr>
        </thead>
        <tbody>
          {details.skills.length === 0 && (
            <tr>
              <td colSpan={3}>Keine Positionsexpertise vorhanden</td>
            </tr>
          )}
          {details.skills.map((skill) => (
            <tr key={skill.position}>
              <td>{skill.position}</td>
              <td>{skill.rankLabel}</td>
              <td>
                {skill.expertise.toLocaleString('de-DE')}
                <br />
                <small>
                  {skill.next
                    ? `Noch ${skill.next.missingExpertise.toLocaleString('de-DE')} XP bis ${skill.next.label}`
                    : 'Maximalrang erreicht'}
                </small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="flex items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          setCount(Number(countInput) || 5);
        }}
      >
        <strong className="text-swu-primary">Erfahrungsprotokoll</strong>
        <input
          aria-label="Anzahl Einträge"
          value={countInput}
          onChange={(event) => setCountInput(event.target.value)}
          className="w-12 border border-swu-border bg-swu-surface px-1"
        />
        <button type="submit" className="border border-swu-border px-2">
          Aktualisieren
        </button>
      </form>
      <ul className="grid gap-1">
        {details.log.length === 0 && <li>Keine Einträge vorhanden</li>}
        {details.log.map((entry) => (
          <li key={entry.id}>
            <span className="text-swu-muted">
              {new Date(entry.createdAt).toLocaleString('de-DE')} · {entry.position ?? '–'}
            </span>
            {entry.promotion && <div className="text-green-500">{entry.promotion}</div>}
            {entry.description && <div>{entry.description}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}
