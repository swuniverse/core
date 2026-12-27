import { PlayerName } from '../../components/PlayerName';
import { BbCodeText } from '../../components/BbCodeText';
import { ShipName } from '../../components/ShipName';
import { Link } from 'react-router-dom';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { formatGameDateTime } from '../../lib/format';
import type { DashboardData } from './types';
import { localeTag, t } from '../../lib/i18n';

/** STU `maindesk/emergencies.twig`; hidden while no distress call is active. */
export function DashboardDistressSignals({ data }: { data: DashboardData }) {
  const signals = data.distressSignals ?? [];
  if (!signals.length) return null;
  return (
    <section className="border border-swu-border bg-swu-surface/70">
      <header className="border-b border-swu-border px-3 py-1.5 text-xs font-bold text-swu-primary">
        {t('Notrufe')}
      </header>
      <div className="overflow-x-auto">
        <table className="swu-table">
          <thead>
            <tr>
              <th>{t('Koordinaten')}</th>
              <th>{t('Info')}</th>
              <th>{t('Notrufsignal')}</th>
              <th>{t('Zeitpunkt')}</th>
            </tr>
          </thead>
          <tbody>
            {signals.map((signal) => (
              <tr key={signal.id}>
                <td className="font-mono">
                  {signal.details?.locationLabel ?? signal.sectorLabel}
                </td>
                <td>
                  {signal.details ? (
                    <>
                      <ShipName name={signal.details.shipName} />{' '}{t('von')}{' '}
                      <Link
                        to={`/players/${signal.details.ownerId}`}
                        className="text-swu-primary hover:text-swu-accent"
                      >
                        <PlayerName name={signal.details.ownerName} />
                      </Link>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td><BbCodeText text={signal.message} as="span" inlineOnly /></td>
                <td className="font-mono text-swu-muted">
                  {formatGameDateTime(signal.startedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function RecentEvents({ data }: { data: DashboardData }) {
  return (
    <section className="border border-swu-border bg-swu-surface/70">
      <header className="flex items-center justify-between border-b border-swu-border px-3 py-2 text-xs font-bold text-swu-primary">
        <span>{t('Letzte Ereignisse')}</span>
        <Link to="/events" className="text-swu-muted hover:text-swu-accent max-lg:-my-1 max-lg:py-1">
          {t('Alle Ereignisse')}
        </Link>
      </header>
      {data.recentEvents.length ? (
        <div className="divide-y divide-swu-border/60">
          {data.recentEvents.slice(0, 10).map((event) => {
            const location =
              event.location?.scope === 'GALAXY'
                ? t('Ebene {{layerId}} · {{x}}|{{y}}', { layerId: event.location.layerId, x: event.location.x, y: event.location.y })
                : event.location?.scope === 'SYSTEM'
                  ? t('System {{systemId}} · {{x}}|{{y}}', { systemId: event.location.systemId, x: event.location.x, y: event.location.y })
                  : event.scope === 'GALAXY' && event.layerId != null && event.x != null && event.y != null
                    ? t('Ebene {{layerId}} · {{x}}|{{y}}', { layerId: event.layerId, x: event.x, y: event.y })
                    : event.scope === 'SYSTEM' && event.systemId != null && event.x != null && event.y != null
                      ? t('System {{systemId}} · {{x}}|{{y}}', { systemId: event.systemId, x: event.x, y: event.y })
                      : null;

            return (
              <div key={event.id} className="px-3 py-2 text-xs">
                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                  <time className="shrink-0 font-mono text-swu-muted">
                    {formatGameDateTime(event.createdAt)}
                  </time>
                  <BbCodeText text={event.text} className="text-swu-text" as="span" inlineOnly />
                </div>
                {location && (
                  <span className="mt-0.5 block font-mono text-[10px] text-swu-muted">
                    {location}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="px-3 py-3 text-xs text-swu-muted">
          {t('Keine aktuellen Ereignisse.')}
        </p>
      )}
    </section>
  );
}
export function DashboardMessages({ data }: { data: DashboardData }) {
  const posts = data.holonetPosts.slice(0, 5);
  return (
    <section className="border border-swu-border bg-swu-surface/70">
      <header className="flex justify-between border-b border-swu-border px-3 py-1.5 text-xs font-bold text-swu-primary">
        <Link
          to={posts[0] ? `/holonet/${posts[0].id}` : '/holonet'}
          className="hover:text-swu-accent max-lg:-my-1 max-lg:py-1"
        >
          {t('Neue HoloNet-Beiträge ({{holonetNewCount}})', { holonetNewCount: data.holonetNewCount })}
        </Link>
        <Link to="/holonet" className="text-swu-muted hover:text-swu-accent max-lg:-my-1 max-lg:py-1">
          {t('HoloNet →')}
        </Link>
      </header>
      {posts.length ? (
        <div className="divide-y divide-swu-border/60">
          {posts.map((post) => (
            <Link
              key={post.id}
              to={`/holonet/${post.id}`}
              className="grid grid-cols-[1fr_auto] gap-2 px-3 py-2 text-xs hover:bg-white/[0.04]"
            >
              <strong className="truncate text-swu-text">{post.title}</strong>
              <span className="font-mono text-[9px] text-swu-muted">
                {t('{{commentCount}} Kommentare', { commentCount: post.commentCount })}
              </span>
              <span className="col-span-2 text-[9px] text-swu-muted">
                {t('von')}{' '}<PlayerName name={post.author?.username ?? post.authorName ?? t('Unbekannt')} /> ·{' '}
                {formatGameDateTime(post.createdAt)}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="px-3 py-3 text-xs text-swu-muted">
          {t('Keine neuen Beiträge.')}
        </p>
      )}
    </section>
  );
}
export function DashboardLimits({ data }: { data: DashboardData }) {
  const limits = data.colonizationLimits?.limits;
  return (
    <div className="space-y-2">
      <section className="border border-swu-border bg-swu-surface/70">
        <header className="border-b border-swu-border px-3 py-1.5 text-center text-xs font-bold text-swu-primary">
          {t('Kolonielimitierung')}
        </header>
        <table className="swu-table">
          <thead>
            <tr>
              <th>{t('Typ')}</th>
              <th>{t('Belegt')}</th>
              <th>{t('Limit')}</th>
            </tr>
          </thead>
          <tbody>
            {([
              { label: t('Planeten'), image: '/assets/planets/800800001s.png', limit: limits?.planet },
              { label: t('Monde'), image: '/assets/planets/800800029s.png', limit: limits?.moon },
              ...(limits?.asteroid?.limit
                ? [
                    {
                      label: t('Asteroiden'),
                      image: '/assets/planets/800800044s.png',
                      limit: limits.asteroid,
                    },
                  ]
                : []),
            ]).map(({ label, image, limit }) => (
              <tr key={label}>
                <td>
                  <span className="flex items-center gap-1" title={label}>
                    <img
                      src={image}
                      alt=""
                      className="size-5 object-contain"
                    />
                    {label}
                  </span>
                </td>
                <td className="swu-table-number">{limit ? limit.count : '—'}</td>
                <td className="swu-table-number">{limit ? limit.limit : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.foodSupply && (
          <div
            className="flex items-center justify-between gap-2 border-t border-swu-border px-3 py-1.5 text-xs"
            title={t('Grundversorgung aller Kolonien geteilt durch die Bevölkerung aller Kolonien. Bestimmt Zuzug und Crew.')}
          >
            <span className="text-swu-muted">{t('Grundversorgung')}</span>
            <span className="font-mono text-swu-text">
              {t('{{absolute}} / {{population}} Bev.', { absolute: data.foodSupply.absolute.toLocaleString(localeTag()), population: data.foodSupply.population.toLocaleString(localeTag()) })}{' '}
              <span
                className={
                  data.foodSupply.percent >= 100 ? 'text-green-400' : 'text-amber-300'
                }
              >
                {data.foodSupply.percent} %
              </span>
            </span>
          </div>
        )}
      </section>
      <section className="border border-swu-border bg-swu-surface/70">
        <header className="border-b border-swu-border px-3 py-1.5 text-center text-xs font-bold text-swu-primary">
          {t('Crewlimitierung')}
        </header>
        <div className="flex items-center justify-center gap-1 px-3 py-3 font-mono text-xs text-swu-text">
          <img
            src="/assets/navigation/menu_ships0.png"
            alt=""
            className="size-6 object-contain"
            title={t('Crew auf Schiffen und Stationen')}
          />
          {data.crewInfo
            ? `${data.crewInfo.assigned}/${data.crewInfo.globalLimit}`
            : '—'}
          <img
            src="/assets/bev/bev_free_5_1.png"
            alt=""
            className="size-6 object-contain"
            title={t('Globales Crewlimit')}
          />
        </div>
      </section>
      <section className="border border-swu-border bg-swu-surface/70">
        <header className="border-b border-swu-border px-3 py-1.5 text-center text-xs font-bold text-swu-primary">
          {t('Zufällige Spieler (online)')}
        </header>
        {data.onlinePlayers.length ? (
          <div className="flex flex-wrap justify-center gap-1 px-2 py-2">
            {data.onlinePlayers.map((player) => (
              <Link
                key={player.id}
                to={`/players/${player.id}`}
                title={player.username}
                className="hover:opacity-80"
              >
                <PlayerAvatar
                  name={player.username}
                  avatar={player.avatar}
                  faction={player.faction as never}
                  alt={player.username}
                  className="size-10"
                />
              </Link>
            ))}
          </div>
        ) : (
          <p className="px-3 py-3 text-center text-xs text-swu-muted">
            {t('Kein Spieler online')}
          </p>
        )}
      </section>
    </div>
  );
}
