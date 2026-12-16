import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Faction } from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { getErrorMessage } from '../lib/errors';
import { api } from '../services/api';
import type { TechState } from './research';
import { ResearchTreeView } from './research-tree';

/** STU `ShowResearchTree`: research points count by level, other commodities count nothing. */
const POINT_WEIGHTS: Record<number, number> = {
  800000248: 1,
  800000249: 2,
  800000250: 3,
  800000251: 4,
  800000252: 4,
  800000253: 4,
  800000254: 4,
  800000255: 4,
};

export function AdminResearchTreePage() {
  const [, setSearchParams] = useSearchParams();
  const [factions, setFactions] = useState<{ key: Faction; name: string }[]>([]);
  const [faction, setFaction] = useState(Faction.REBEL_ALLIANCE);
  const [techs, setTechs] = useState<TechState[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<{ key: Faction; name: string }[]>('/factions')
      .then((all) => setFactions(all.filter(({ key }) => Object.values(Faction).includes(key))))
      .catch((err) => setError(getErrorMessage(err, 'Fraktionen konnten nicht geladen werden.')));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setTechs(null);
    setError('');
    api
      .get<TechState[]>(`/research/admin/tree/${faction}`)
      .then((data) => {
        if (!cancelled) setTechs(data);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Forschungsbaum konnte nicht geladen werden.'));
      });
    return () => {
      cancelled = true;
    };
  }, [faction]);

  const points = (techs ?? []).reduce(
    (sum, tech) => sum + tech.pointsRequired * (POINT_WEIGHTS[tech.commodity?.id ?? 0] ?? 0),
    0,
  );

  return (
    <div className="h-[calc(100vh-64px)] w-full">
      <div className="flex flex-wrap items-center gap-4 border-b border-swu-border px-4 py-2">
        <PageHeader segments={[{ label: 'Admin', to: '/admin' }, { label: 'Forschungsbaum' }]} />
        <label className="text-xs text-swu-muted">
          Fraktion
          <select
            className="ml-2 border border-swu-border bg-swu-bg px-2 py-1 text-swu-text"
            value={faction}
            onChange={(event) => {
              setSearchParams({});
              setFaction(event.target.value as Faction);
            }}
          >
            {factions.map(({ key, name }) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {techs && (
          <span className="text-xs text-swu-muted">
            {techs.length} Technologien · Punkte insgesamt: {points}
          </span>
        )}
      </div>
      {error && <p role="alert" className="p-4 text-xs text-red-400">{error}</p>}
      {techs ? (
        <ResearchTreeView techs={techs} />
      ) : (
        !error && <p className="p-4 text-xs text-swu-muted">Tech-Tree wird geladen...</p>
      )}
    </div>
  );
}
