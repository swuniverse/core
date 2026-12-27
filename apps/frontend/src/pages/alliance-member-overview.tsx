import { PlayerName } from '../components/PlayerName';
import { BbCodeText } from '../components/BbCodeText';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PmLink } from '../components/PmLink';
import {
  type AllianceColonyStockDto,
  type AllianceMemberColonyDto,
  type AllianceMemberOperationsDto,
  type AllianceMemberOverviewDto,
} from '@swuniverse/shared';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ApiError, api } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { ShipName } from '../components/ShipName';
import { useLiveEffect } from '../hooks/use-live-effect';
import { localeTag, t } from '../lib/i18n';

const dateTimeFormatter = () => new Intl.DateTimeFormat(localeTag(), {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatLastActive(lastActiveAt: string | null): string {
  return lastActiveAt
    ? dateTimeFormatter().format(new Date(lastActiveAt))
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

  useLiveEffect(() => {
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
        {t('Der Lagerbestand konnte nicht geladen werden.')}
      </p>
    );
  }
  if (!stock) {
    return (
      <p className="text-xs text-swu-muted">{t('Lagerbestand wird geladen …')}</p>
    );
  }
  if (stock.items.length === 0) {
    return <p className="text-xs text-swu-muted">{t('Das Lager ist leer.')}</p>;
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
        <span>{colony.sector}</span>
        <span>
          {t('Energie {{energy}}/{{energyMax}}', { energy: colony.energy, energyMax: colony.energyMax })}
        </span>
        <span>
          {t('Lager {{storageUsed}}/{{storageMax}}', { storageUsed: colony.storageUsed, storageMax: colony.storageMax })}
        </span>
        <span>
          {t('Bevölkerung {{population}}/{{populationMax}}', { population: colony.population, populationMax: colony.populationMax })}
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
          {t('Letzte Aktivität: {{lastActiveAt}}', { lastActiveAt: formatLastActive(member.lastActiveAt) })}
        </span>
        <span className="text-xs text-swu-muted">
          {t('Crew {{assigned}}/{{limit}}', { assigned: member.crew.assigned, limit: member.crew.limit })}
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-3 border-l border-swu-border pl-3">
          <section>
            <h3 className="text-xs font-bold text-swu-accent">{t('Kolonien')}</h3>
            {member.colonies.length === 0 ? (
              <p className="text-xs text-swu-muted">{t('Keine Kolonien.')}</p>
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
            <h3 className="text-xs font-bold text-swu-accent">{t('Schiffe')}</h3>
            {member.shipGroups.length === 0 ? (
              <p className="text-xs text-swu-muted">{t('Keine Schiffe.')}</p>
            ) : (
              member.shipGroups.map((group) => (
                <div key={group.shipClassId} className="py-1">
                  <p className="text-xs font-bold">
                    {group.shipClassName} ({group.ships.length})
                  </p>
                  <ul>
                    {group.ships.map((ship) => (
                      <li key={ship.id} className="text-xs">
                        <ShipName name={ship.name} /> – {ship.sector}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>
          <section>
            <h3 className="text-xs font-bold text-swu-accent">{t('Crew')}</h3>
            <p className="text-xs">
              {t('Crew-Auslastung: {{assigned}} von {{limit}}', { assigned: member.crew.assigned, limit: member.crew.limit })}
            </p>
          </section>
          <div className="flex gap-3 text-xs">
            <Link
              to={`/players/${member.userId}`}
              className="text-swu-accent hover:underline"
            >
              {t('Profil')}
            </Link>
            <PmLink
              playerId={member.userId}
              playerName={member.name}
              className="text-swu-accent hover:underline"
            >
              {t('Nachricht')}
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

  useLiveEffect(() => {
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
            ? t('Die Mitgliederübersicht ist nicht verfügbar.')
            : t('Die Mitgliederübersicht konnte nicht geladen werden.'),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="space-y-4">
      <PageHeader
        segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Allianz'), to: `/alliances/${id}` }, { label: t('Mitgliederübersicht') }]}
      />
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
