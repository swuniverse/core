import { PlayerName } from '../components/PlayerName';
import { BbCodeText } from '../components/BbCodeText';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PmLink } from '../components/PmLink';
import {
  type AllianceColonyStockDto,
  type AllianceMemberColonyDto,
  type AllianceMemberOperationsDto,
  type AllianceMemberOverviewDto,
  type SpaceLocationDto,
} from '@swuniverse/shared';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ApiError, api } from '../services/api';
import { ShipName } from '../components/ShipName';

const dateTimeFormatter = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatLocation(location: SpaceLocationDto | null): string {
  if (!location) return 'unbekannt';
  return location.scope === 'SYSTEM'
    ? `System ${location.systemId} (${location.x}|${location.y})`
    : `Sektor (${location.x}|${location.y})`;
}

function formatLastActive(lastActiveAt: string | null): string {
  return lastActiveAt
    ? dateTimeFormatter.format(new Date(lastActiveAt))
    : 'unbekannt';
}

function ColonyStock({
  allianceId,
  colonyId,
}: {
  allianceId: number;
  colonyId: number;
}) {
  const [stock, setStock] = useState<AllianceColonyStockDto | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<AllianceColonyStockDto>(
        `/alliances/${allianceId}/member-overview/colonies/${colonyId}/stock`,
      )
      .then((result) => {
        if (!cancelled) setStock(result);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [allianceId, colonyId]);

  if (failed) {
    return (
      <p role="alert" className="text-xs text-red-300">
        Der Lagerbestand konnte nicht geladen werden.
      </p>
    );
  }
  if (!stock) {
    return (
      <p className="text-xs text-swu-muted">Lagerbestand wird geladen …</p>
    );
  }
  if (stock.items.length === 0) {
    return <p className="text-xs text-swu-muted">Das Lager ist leer.</p>;
  }
  return (
    <ul className="text-xs">
      {stock.items.map((item) => (
        <li key={item.commodityId} className="flex gap-3">
          <span>{item.name}</span>
          <span>{item.amount}</span>
        </li>
      ))}
    </ul>
  );
}

function ColonyRow({
  allianceId,
  colony,
}: {
  allianceId: number;
  colony: AllianceMemberColonyDto;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-1 text-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full flex-wrap gap-x-4 gap-y-1 text-left"
      >
        <span className="font-bold text-swu-primary"><BbCodeText text={colony.name} as="span" inlineOnly /></span>
        <span>{formatLocation(colony.location)}</span>
        <span>
          Energie {colony.energy}/{colony.energyMax}
        </span>
        <span>
          Lager {colony.storageUsed}/{colony.storageMax}
        </span>
        <span>
          Bevölkerung {colony.population}/{colony.populationMax}
        </span>
      </button>
      {open && (
        <div className="mt-1 border-l border-swu-border pl-3">
          <ColonyStock allianceId={allianceId} colonyId={colony.id} />
        </div>
      )}
    </li>
  );
}

function MemberRow({
  allianceId,
  member,
}: {
  allianceId: number;
  member: AllianceMemberOperationsDto;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-2 text-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-left"
      >
        <PlayerAvatar
          name={member.name}
          avatar={member.avatar}
          faction={member.faction}
          decorative
          className="size-9 text-sm"
        />
        <span className="font-bold text-swu-primary">
          <PlayerName name={member.name} playerId={member.userId} />
        </span>
        {member.roles.length > 0 && (
          <span className="text-xs text-swu-muted">
            {member.roles.map((role) => role.title).join(', ')}
          </span>
        )}
        <span className="text-xs text-swu-muted">
          Letzte Aktivität: {formatLastActive(member.lastActiveAt)}
        </span>
        <span className="text-xs text-swu-muted">
          Crew {member.crew.assigned}/{member.crew.limit}
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-3 border-l border-swu-border pl-3">
          <section>
            <h3 className="text-xs font-bold text-swu-accent">Kolonien</h3>
            {member.colonies.length === 0 ? (
              <p className="text-xs text-swu-muted">Keine Kolonien.</p>
            ) : (
              <ul>
                {member.colonies.map((colony) => (
                  <ColonyRow
                    key={colony.id}
                    allianceId={allianceId}
                    colony={colony}
                  />
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="text-xs font-bold text-swu-accent">Schiffe</h3>
            {member.shipGroups.length === 0 ? (
              <p className="text-xs text-swu-muted">Keine Schiffe.</p>
            ) : (
              member.shipGroups.map((group) => (
                <div key={group.shipClassId} className="py-1">
                  <p className="text-xs font-bold">
                    {group.shipClassName} ({group.ships.length})
                  </p>
                  <ul>
                    {group.ships.map((ship) => (
                      <li key={ship.id} className="text-xs">
                        <ShipName name={ship.name} /> – {formatLocation(ship.location)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>
          <section>
            <h3 className="text-xs font-bold text-swu-accent">Crew</h3>
            <p className="text-xs">
              Crew-Auslastung: {member.crew.assigned} von {member.crew.limit}
            </p>
          </section>
          <div className="flex gap-3 text-xs">
            <Link
              to={`/players/${member.userId}`}
              className="text-swu-accent hover:underline"
            >
              Profil
            </Link>
            <PmLink
              playerId={member.userId}
              playerName={member.name}
              className="text-swu-accent hover:underline"
            >
              Nachricht
            </PmLink>
          </div>
        </div>
      )}
    </li>
  );
}

export function AllianceMemberOverviewPage() {
  const { id } = useParams<{ id: string }>();
  const [overview, setOverview] = useState<AllianceMemberOverviewDto | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api
      .get<AllianceMemberOverviewDto>(`/alliances/${id}/member-overview`)
      .then((result) => {
        if (cancelled) return;
        setOverview(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setOverview(null);
        setError(
          err instanceof ApiError && (err.status === 403 || err.status === 404)
            ? 'Die Mitgliederübersicht ist nicht verfügbar.'
            : 'Die Mitgliederübersicht konnte nicht geladen werden.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="space-y-4">
      <Link
        to={id ? `/alliances/${id}` : '/alliances'}
        className="text-xs text-swu-muted hover:text-swu-accent"
      >
        ← Allianz
      </Link>
      <h1
        className="text-2xl font-bold text-swu-accent"
        style={{ fontFamily: 'var(--font-swu-display)' }}
      >
        Mitgliederübersicht
      </h1>
      {error && (
        <p
          role="alert"
          className="border border-swu-danger/60 bg-swu-danger/10 px-3 py-2 text-sm text-red-300"
        >
          {error}
        </p>
      )}
      {overview && (
        <ul className="divide-y divide-swu-border border border-swu-border px-3">
          {overview.members.map((member) => (
            <MemberRow
              key={member.userId}
              allianceId={overview.allianceId}
              member={member}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
