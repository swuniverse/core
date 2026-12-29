import { PlayerName } from '../components/PlayerName';
import { BbCodeText } from '../components/BbCodeText';
import { ShipName } from '../components/ShipName';
import { useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { PlanetImg } from '../components/PlanetImg';
import {
  ColonyScans,
  ColonySurfaceDialog,
  type ColonyScanProjection,
} from '../components/database/ColonyScans';
import {
  celestialObjectTypeLabel,
  SystemRasterMap,
  type SystemRasterDetail,
} from '../components/database/SystemRasterMap';
import { StatisticsView } from '../components/database/StatisticsView';
import { DatabaseProgress } from '../components/database/DatabaseProgress';
import { PageHeader } from '../components/PageHeader';
import { ActionResult, useActionResult } from '../components/ActionResult';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PmLink } from '../components/PmLink';
import { CrewOverview } from './database-crew';
import { CrewSpeciesModeration } from './database-crew-species-moderation';
import { useAuthStore } from '../stores/auth.store';
import { PageNumbers } from '../components/messaging/MessageCard';
import { commodityImage, shipImage, systemTypeImage } from '../lib/assets';
import { formatDateTime, formatNumber } from '../lib/format';
import { api } from '../services/api';
import type {
  CommodityLocationsOverviewDto,
  CommodityOverviewEntryDto,
  DatabaseHullCatalogDto,
  DatabaseCrewDto,
  CrewSpeciesModerationDto,
  DatabaseLayerChoiceDto,
  DatabaseSystemTypesDto,
  DatabasePlanetTypesDto,
  DatabaseRegionsDto,
  DatabaseSettlerListDto,
  DatabaseSettlerSortField,
  DatabaseTradePostsDto,
  DatabaseRpgShipsDto,
  Faction,
} from '@swuniverse/shared';
import { useLiveEffect } from '../hooks/use-live-effect';
import { localeTag, t } from '../lib/i18n';

type RankingKey =
  | 'discoveries'
  | 'research'
  | 'crew-training'
  | 'flights'
  | 'rpg'
  | 'aurodium'
  | 'trade-posts'
  | 'colony-worth'
  | 'colony-production'
  | 'satisfied-workers';

type View =
  | 'settlers'
  | 'rankings'
  | 'system-types'
  | 'regions'
  | 'systems'
  | 'ship-classes'
  | 'station-classes'
  | 'planet-types'
  | 'prestige-history'
  | 'commodity-overview'
  | 'trade-posts'
  | 'rpg-ships'
  | 'npcs'
  | 'crew'
  | 'crew-species-moderation'
  | 'statistics';

type NpcAdminEntry = {
  id: number;
  username: string;
  displayName: string | null;
  avatar: string | null;
  faction: Faction | null;
  factionName: string | null;
};
type NpcsAndAdmins = {
  npcs: NpcAdminEntry[];
  administrators: NpcAdminEntry[];
};
type Ranking = {
  userId?: number;
  username?: string;
  avatar?: string | null;
  faction?: Faction | null;
  /** Discoverer ranking: time of the latest discovery. */
  scoredAt?: string;
  score: string | number;
  shipCount?: number;
  postName?: string;
  networkName?: string;
};
type RankingDetail = {
  title: string;
  metricLabel: string;
  description?: string[];
  anonymous?: boolean;
  /** Ranks trade posts instead of players. */
  kind?: 'trade-posts';
  entries: Array<Ranking & { rank: number; colonyName?: string }>;
  currentUser: (Ranking & { rank: number; colonyName?: string }) | null;
};
type SystemTypes = DatabaseSystemTypesDto;
type SystemCatalog = {
  layers: Array<{
    id: number;
    name: string;
    entries: Array<
      | { discovered: false; name: '???' }
      | {
          discovered: true;
          systemId: number;
          name: string;
          cx: number;
          cy: number;
          systemTypeName: string;
          discoveredAt: string;
        }
    >;
  }>;
};
type AvailableSystemDetail = SystemRasterDetail & {
  availability: 'AVAILABLE';
  id: number;
  name: string;
  layerId: number;
  cx: number;
  cy: number;
  systemTypeName: string;
  colonies: Array<{
    id: number;
    name: string;
    owner: { id: number; username: string } | null;
    isOwn: boolean;
    isAbandoned: boolean;
    posX: number;
    posY: number;
    celestialObjectId: number | null;
    canMessageOwner: boolean;
  }>;
  scans: ColonyScanProjection[];
};

type SystemDetail =
  | AvailableSystemDetail
  | { availability: 'ASTROMETRY_REQUIRED' };

type ShipClasses = DatabaseHullCatalogDto;
type PlanetTypes = DatabasePlanetTypesDto;
type PrestigeHistory = {
  prestige: number;
  entries: Array<{
    id: number;
    amount: number;
    description: string;
    createdAt: string;
  }>;
};

const groups: Array<{
  title: string;
  entries: Array<{
    label: string;
    view?: View;
    ranking?: RankingKey;
    note?: string;
    /** Shown only to admins and holders of this permission. */
    permission?: string;
  }>;
}> = [
  {
    get title() { return t('Schiffe & Stationen'); },
    entries: [
      { get label() { return t('Schiffsrümpfe'); }, view: 'ship-classes' },
      { get label() { return t('Stationsrümpfe'); }, view: 'station-classes' },
      { get label() { return t('RPG-Schiffe'); }, view: 'rpg-ships' },
    ],
  },
  {
    get title() { return t('Karte'); },
    entries: [
      { get label() { return t('Sternensysteme'); }, view: 'systems' },
      { get label() { return t('Planetentypen'); }, view: 'planet-types' },
      { get label() { return t('Sternensystemtypen'); }, view: 'system-types' },
    ],
  },
  {
    get title() { return t('Wichtige Orte'); },
    entries: [
      { get label() { return t('Regionen'); }, view: 'regions' },
      { get label() { return t('Handelsstationen'); }, view: 'trade-posts' },
    ],
  },
  {
    get title() { return t('Siedler'); },
    entries: [
      {
        get label() { return t('Die 10 besten Entdecker'); },
        view: 'rankings',
        ranking: 'discoveries',
      },
      {
        get label() { return t('Die 10 besten Forscher'); },
        view: 'rankings',
        ranking: 'research',
      },
      {
        get label() { return t('Die 10 bestbewerteten RPG-Schreiber'); },
        view: 'rankings',
        ranking: 'rpg',
      },
      { get label() { return t('Crew'); }, view: 'crew' },
      { get label() { return t('Crew-Moderation'); }, view: 'crew-species-moderation', permission: 'CREW_SPECIES_MODERATION' },
    ],
  },
  {
    get title() { return t('Schiffe (anonym)'); },
    entries: [
      {
        get label() { return t('Die Top 10 der Vielflieger'); },
        view: 'rankings',
        ranking: 'flights',
      },
      {
        get label() { return t('Die 10 besten Ausbilder'); },
        view: 'rankings',
        ranking: 'crew-training',
      },
    ],
  },
  {
    get title() { return t('Handel'); },
    entries: [
      {
        get label() { return t('Die 10 Günstlinge der Hutten'); },
        view: 'rankings',
        ranking: 'aurodium',
      },
      {
        get label() { return t('Die 10 aktivsten Handelsposten'); },
        view: 'rankings',
        ranking: 'trade-posts',
      },
    ],
  },
  {
    get title() { return t('Kolonien'); },
    entries: [
      {
        get label() { return t('Die Top 10 der besten Arbeitgeber'); },
        view: 'rankings',
        ranking: 'satisfied-workers',
      },
      {
        get label() { return t('Die Top 10 der Architekten'); },
        view: 'rankings',
        ranking: 'colony-worth',
      },
      {
        get label() { return t('Die Top 10 der Produzenten'); },
        view: 'rankings',
        ranking: 'colony-production',
      },
    ],
  },
  {
    get title() { return t('Sonstiges'); },
    entries: [
      { get label() { return t('Siedlerliste'); }, view: 'settlers' },
      { get label() { return t('NPCs & Administratoren'); }, view: 'npcs' },
      { get label() { return t('Warenübersicht'); }, view: 'commodity-overview' },
      { get label() { return t('Statistiken'); }, view: 'statistics' },
      { get label() { return t('Ansehenshistorie'); }, view: 'prestige-history' },
    ],
  },
];

export function DatabasePage() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') as View | null;
  const ranking = params.get('ranking') as RankingKey | null;
  const layerId = params.get('layerId');
  const settlerQuery = view === 'settlers' ? settlerQueryString(params) : '';
  const isLayerCatalog = view === 'system-types' || view === 'planet-types' || view === 'regions' || view === 'trade-posts';
  const [reloadKey, setReloadKey] = useState(0);
  const loadedViewRef = useRef<View | null>(null);
  const [data, setData] = useState<unknown>(null);
  const [layerChoices, setLayerChoices] = useState<DatabaseLayerChoiceDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useLiveEffect((background) => {
    if (!view || view === 'statistics') return void setData(null);
    // Paging, sorting or searching the settler list, or reloading the crew list, keeps the table (and its state) mounted.
    if (!background && !((view === 'settlers' || view === 'crew') && loadedViewRef.current === view)) setData(null);
    loadedViewRef.current = view;
    let current = true;
    if (!background) setLayerChoices([]);
    setError(null);
    const path = view === 'commodity-overview'
      ? '/database/commodities/overview'
      : view === 'settlers'
        ? `/database/settlers${settlerQuery ? `?${settlerQuery}` : ''}`
      : `/database/${view}${view === 'rankings' && ranking ? `/${ranking}` : ''}${isLayerCatalog && layerId ? `?layerId=${encodeURIComponent(layerId)}` : ''}`;
    const response = isLayerCatalog
      ? api.get<DatabaseSystemTypesDto | DatabasePlanetTypesDto | DatabaseRegionsDto | DatabaseTradePostsDto>(path).then((catalog) => {
          setLayerChoices(catalog.layers);
          return catalog;
        })
      : api.get<unknown>(path);
    response
      .then((next) => current && setData(next))
      .catch((err: unknown) =>
        current && setError(
          err instanceof Error
            ? err.message
            : t('Daten konnten nicht geladen werden'),
        ),
      );
    return () => {
      current = false;
    };
  }, [view, ranking, isLayerCatalog, layerId, settlerQuery, reloadKey]);

  const select = (next: View, nextRanking?: RankingKey) =>
    setParams(
      nextRanking ? { view: next, ranking: nextRanking } : { view: next },
    );
  if (!view) return <Hub onSelect={select} />;
  return (
    <section className="space-y-3 p-4 sm:p-6">
      <button
        type="button"
        onClick={() => setParams({})}
        className="text-xs text-swu-muted hover:text-swu-accent"
      >
        {t('← Datenbank')}
      </button>
      <PageHeader
        segments={[
          { label: t('Datenbank'), to: '/database' },
          { label: titleFor(view) },
        ]}
      />
      {error ? (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      ) : view === 'statistics' ? (
        <StatisticsView />
      ) : !data ? (
        <p className="text-swu-muted">{t('Datenbank wird geladen...')}</p>
      ) : (
        <>
          {isLayerCatalog && (
            <label className="block text-xs text-swu-muted">
              {t('Kartenebene')}
              <select
                aria-label={t('Kartenebene')}
                value={layerId ?? ''}
                onChange={(event) => setParams({ view, ...(event.target.value ? { layerId: event.target.value } : {}) })}
                className="ml-2 border border-swu-border bg-swu-bg px-2 py-1 text-swu-text"
              >
                <option value="">{t('Alle bekannten Ebenen')}</option>
                {layerChoices.map((layer) => (
                  <option key={layer.id} value={layer.id}>{layer.name}</option>
                ))}
              </select>
            </label>
          )}
          <Detail view={view} data={data} reload={() => setReloadKey((key) => key + 1)} />
        </>
      )}
    </section>
  );
}

export function DatabaseSystemDetailPage() {
  const { state } = useLocation();
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<SystemDetail | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<number | null>(null);
  const [openScan, setOpenScan] = useState<ColonyScanProjection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actionResult = useActionResult();

  useLiveEffect((background) => {
    if (!id) return;
    if (!background) {
      setDetail(null);
      setSelectedFieldId(null);
      setOpenScan(null);
    }
    setError(null);
    api
      .get<SystemDetail>(`/database/systems/${id}`)
      .then(setDetail)
      .catch((err: unknown) =>
        setError(
          err instanceof Error
            ? err.message
            : t('Systemeintrag konnte nicht geladen werden'),
        ),
      );
  }, [id]);

  if (error) {
    return <SystemEntryError message={error} />;
  }
  if (!detail) {
    return (
      <p className="p-4 text-swu-muted sm:p-6">{t('Systemeintrag wird geladen...')}</p>
    );
  }
  if (detail.availability === 'ASTROMETRY_REQUIRED') {
    return (
      <section className="space-y-3 p-4 sm:p-6">
        <SystemCatalogLink />
        <p className="border border-swu-border bg-black/30 p-3 text-sm text-swu-muted">
          {t('Dieses Sternensystem wurde noch nicht erfolgreich vollständig kartographiert.')}
        </p>
      </section>
    );
  }

  const selectedField =
    detail.fields.find((field) => field.id === selectedFieldId) ?? null;
  const reload = async () => {
    const next = await api.get<SystemDetail>(`/database/systems/${id}`);
    setDetail(next);
  };
  const deleteScan = async (scanId: number) => {
    actionResult.clear();
    try {
      await api.delete(`/spacecraft/colony-scans/${scanId}`);
      setOpenScan(null);
      await reload();
    } catch (err: unknown) {
      actionResult.show([err instanceof Error ? err.message : t('Scan konnte nicht gelöscht werden')]);
    }
  };
  return (
    <section className="swu-map min-w-0 space-y-3 p-2 sm:p-6">
      <SystemCatalogLink />
      <ActionResult messages={actionResult.messages} onClose={actionResult.clear} />
      <header className="rounded border border-swu-border bg-swu-surface px-3 py-2">
        <h1 className="font-bold text-amber-200">{detail.name}</h1>
        <p className="text-sm text-swu-muted">
          {t('{{systemTypeName}} · Koordinaten: {{cx}}:{{cy}}', { systemTypeName: detail.systemTypeName, cx: detail.cx, cy: detail.cy })}
        </p>
        <Link
          className="mt-2 inline-block text-xs text-swu-accent hover:underline"
          to={`/starmap?layer=${detail.layerId}&x=${detail.cx}&y=${detail.cy}`}
        >
          {t('Sternenkarte öffnen')}
        </Link>
      </header>
      <p className="text-xs text-swu-muted">
        {t('Kartographischer Systemeintrag: statische Informationen, keine taktischen Aktionen verfügbar.')}
      </p>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
        <SystemRasterMap
          key={detail.id}
          fromStarmap={state?.fromStarmap === true}
          detail={detail}
          selectedFieldId={selectedFieldId}
          onSelectField={setSelectedFieldId}
        />
        <SystemContextPanel detail={detail} field={selectedField} />
      </div>
      <section className="border border-swu-border bg-black/30">
        <h2 className="border-b border-swu-border px-3 py-2 font-bold text-swu-primary">
          {t('Kolonien')}
        </h2>
        {detail.colonies.length === 0 ? (
          <p className="p-3 text-sm text-swu-muted">{t('Keine aktuellen Kolonien.')}</p>
        ) : (
          <ul className="divide-y divide-swu-border/60">
            {detail.colonies.map((colony) => (
              <li key={colony.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span><BbCodeText text={colony.name} as="span" inlineOnly /></span>
                <span className="font-mono text-xs text-swu-muted">
                  {colony.posX}:{colony.posY}
                </span>
                {colony.isOwn && <span className="text-xs text-swu-primary">{t('eigene Kolonie')}</span>}
                {colony.isAbandoned && <span className="text-xs text-swu-muted">{t('aufgegeben')}</span>}
                {colony.canMessageOwner && colony.owner && (
                  <PmLink
                    className="ml-auto text-xs text-swu-accent hover:underline"
                    playerId={colony.owner.id}
                    playerName={colony.owner.username}
                  >
                    {t('Nachricht an')}{' '}<PlayerName name={colony.owner.username} />
                  </PmLink>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <ColonyScans scans={detail.scans} onOpen={setOpenScan} onDelete={deleteScan} />
      {openScan && <ColonySurfaceDialog scan={openScan} onClose={() => setOpenScan(null)} />}
    </section>
  );
}

function SystemCatalogLink() {
  return (
    <Link
      to="/database?view=systems"
      className="text-xs text-swu-muted hover:text-swu-accent"
    >
      {t('← Sternensysteme')}
    </Link>
  );
}

function SystemEntryError({ message }: { message: string }) {
  return (
    <section className="space-y-3 p-4 sm:p-6">
      <SystemCatalogLink />
      <p role="alert" className="text-red-300">
        {message}
      </p>
    </section>
  );
}

function SystemContextPanel({
  detail,
  field,
}: {
  detail: AvailableSystemDetail;
  field: SystemRasterDetail['fields'][number] | null;
}) {
  return (
    <aside className="border border-swu-border bg-black/30 p-3 text-sm lg:sticky lg:top-3">
      {field ? (
        <>
          <h2 className="font-bold text-swu-primary">
            {t('Feld {{sx}}:{{sy}}', { sx: field.sx, sy: field.sy })}
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-swu-muted">{t('Feldtyp')}</dt>
            <dd>{field.fieldType.name}</dd>
            {field.celestialObject && (
              <>
                <dt className="text-swu-muted">{t('Objekt')}</dt>
                <dd>{field.celestialObject.name ?? t('Unbenannt')}</dd>
                <dt className="text-swu-muted">{t('Typ')}</dt>
                <dd>{celestialObjectTypeLabel(field.celestialObject.objectType)}</dd>
                {field.celestialObject.description && (
                  <>
                    <dt className="text-swu-muted">{t('Beschreibung')}</dt>
                    <dd>{field.celestialObject.description}</dd>
                  </>
                )}
              </>
            )}
          </dl>
          {!field.celestialObject && (
            <p className="mt-2 text-swu-muted">{t('Kein Himmelskörper auf diesem Feld.')}</p>
          )}
        </>
      ) : (
        <>
          <h2 className="font-bold text-swu-primary">{detail.name}</h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-swu-muted">{t('Systemtyp')}</dt>
            <dd>{detail.systemTypeName}</dd>
            <dt className="text-swu-muted">{t('Koordinaten:')}</dt>
            <dd className="font-mono">
              {detail.cx}:{detail.cy}
            </dd>
            <dt className="text-swu-muted">{t('Rastergröße:')}</dt>
            <dd>
              {detail.maxX} × {detail.maxY}
            </dd>
          </dl>
        </>
      )}
    </aside>
  );
}


function Hub({
  onSelect,
}: {
  onSelect: (view: View, ranking?: RankingKey) => void;
}) {
  const user = useAuthStore((state) => state.user);
  const allowed = (entry: { permission?: string }) =>
    !entry.permission || Boolean(user?.isAdmin) || Boolean(user?.permissions?.includes(entry.permission));
  return (
    <section className="space-y-4 p-4 sm:p-6">
      <PageHeader segments={[{ label: t('Datenbank') }]} />
      <div data-tutorial="database-progress">
        <DatabaseProgress />
      </div>
      <div data-tutorial="database-topics" className="grid max-w-5xl gap-4 md:grid-cols-3">
        {groups.map((group) => (
          <div
            key={group.title}
            className="border border-swu-border bg-black/30"
          >
            <h2 className="border-b border-swu-border px-2 py-1 text-center text-sm font-bold text-swu-primary">
              {group.title}
            </h2>
            <div className="p-1 text-sm">
              {group.entries.filter(allowed).map((entry) =>
                entry.view ? (
                  <button
                    key={entry.label}
                    type="button"
                    onClick={() => onSelect(entry.view!, entry.ranking)}
                    className="block w-full px-1 py-0.5 text-left text-swu-text hover:bg-swu-primary/10 hover:text-swu-accent"
                  >
                    {entry.label}
                  </button>
                ) : (
                  <div key={entry.label} className="px-1 py-0.5 text-swu-muted">
                    <span>{entry.label}</span>
                    <small className="ml-2 text-[10px] opacity-70">
                      {entry.note}
                    </small>
                  </div>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Detail({ view, data, reload }: { view: View; data: unknown; reload: () => void }) {
  if (view === 'crew') return <CrewOverview data={data as DatabaseCrewDto} onChanged={reload} />;
  if (view === 'crew-species-moderation') return <CrewSpeciesModeration data={data as CrewSpeciesModerationDto} />;
  if (view === 'system-types')
    return <SystemTypes data={data as SystemTypes} />;
  if (view === 'regions') return <Regions data={data as DatabaseRegionsDto} />;
  if (view === 'systems') return <Systems data={data as SystemCatalog} />;
  if (view === 'settlers') return <Settlers data={data as DatabaseSettlerListDto} />;
  if (view === 'npcs') return <NpcsAndAdmins data={data as NpcsAndAdmins} />;
  if (view === 'rankings') return <RankingView data={data as RankingDetail} />;
  if (view === 'prestige-history')
    return <PrestigeHistory data={data as PrestigeHistory} />;
  if (view === 'planet-types')
    return <PlanetTypes data={data as PlanetTypes} />;
  if (view === 'commodity-overview')
    return <CommodityOverview data={data as CommodityOverviewEntryDto[]} />;
  if (view === 'trade-posts')
    return <TradePosts data={data as DatabaseTradePostsDto} />;
  if (view === 'rpg-ships')
    return <RpgShips data={data as DatabaseRpgShipsDto} />;
  if (view === 'station-classes')
    return <ShipClasses data={data as ShipClasses} station />;
  return <ShipClasses data={data as ShipClasses} />;
}

function RpgShips({ data }: { data: DatabaseRpgShipsDto }) {
  return (
    <div className="max-w-3xl border border-swu-border bg-black/30">
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="px-2 py-1">{t('RPG-Schiff')}</th>
            <th>{t('Beschreibung')}</th>
            <th>{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((entry) => (
            <tr key={entry.id} className="border-t border-swu-border/60 align-top">
              <td className="px-2 py-1">{entry.discovered ? entry.name : '???'}</td>
              <td className="whitespace-pre-line">{entry.description || '---'}</td>
              <td>
                {entry.discoveredAt
                  ? new Date(entry.discoveredAt).toLocaleString(localeTag())
                  : '---'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TradePosts({ data }: { data: DatabaseTradePostsDto }) {
  return (
    <div className="max-w-3xl border border-swu-border bg-black/30">
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="px-2 py-1">{t('Handelsposten')}</th>
            <th>{t('Koordinaten')}</th>
            <th>{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((post) => (
            <tr key={post.id} className="border-t border-swu-border/60">
              <td className="px-2 py-1">{post.discovered ? post.name : '???'}</td>
              <td>
                {post.location ? (
                  <Link
                    to={`/starmap?layer=${post.location.layerId}&x=${post.location.x}&y=${post.location.y}`}
                    className="text-swu-accent hover:underline"
                  >
                    {[
                      post.location.systemName,
                      `${post.location.layerName ? `${post.location.layerName} ` : `${t('Ebene {{layerId}}', { layerId: post.location.layerId })} `}${post.location.x}:${post.location.y}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Link>
                ) : (
                  '---'
                )}
              </td>
              <td>
                {post.discoveredAt
                  ? new Date(post.discoveredAt).toLocaleString(localeTag())
                  : '---'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CommodityOverview({ data }: { data: CommodityOverviewEntryDto[] }) {
  const [locations, setLocations] = useState<CommodityLocationsOverviewDto | null>(
    null,
  );
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showLocations = (commodityId: number) => {
    setLoadingId(commodityId);
    setLocations(null);
    setError(null);
    api
      .get<CommodityLocationsOverviewDto>(
        `/database/commodities/${commodityId}/locations`,
      )
      .then(setLocations)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : t('Lagerorte konnten nicht geladen werden')),
      )
      .finally(() => setLoadingId(null));
  };

  return (
    <div className="grid max-w-4xl gap-3 lg:grid-cols-2 lg:items-start">
      <div className="overflow-hidden border border-swu-border bg-black/30 text-xs">
        <table className="w-full">
          <thead className="bg-swu-bg/60 text-left text-swu-muted">
            <tr>
              <th className="px-2 py-1">{t('Ware')}</th>
              <th className="px-2 py-1 text-right">{t('Anzahl')}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((entry) => (
              <tr key={entry.commodityId} className="border-t border-swu-border/60">
                <td className="px-2 py-1">
                  <button
                    type="button"
                    onClick={() => showLocations(entry.commodityId)}
                    className="flex items-center gap-2 text-swu-accent hover:underline"
                  >
                    <img
                      src={commodityImage(entry.commodityId)}
                      alt=""
                      className="h-6 w-6 object-contain"
                    />
                    {entry.commodityName}
                  </button>
                </td>
                <td className="px-2 py-1 text-right font-mono">
                  {formatNumber(entry.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border border-swu-border bg-black/30 text-xs">
        <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
          {t('Lagerorte')}
        </h2>
        {loadingId ? (
          <p className="p-2 text-swu-muted">{t('Lagerorte werden geladen...')}</p>
        ) : error ? (
          <p role="alert" className="p-2 text-red-300">{error}</p>
        ) : locations ? (
          <table className="w-full">
            <thead className="text-left text-swu-muted">
              <tr>
                <th className="px-2 py-1">{t('Typ')}</th>
                <th className="px-2 py-1">{t('Lagerort')}</th>
                <th className="px-2 py-1 text-right">{t('Anzahl')}</th>
              </tr>
            </thead>
            <tbody>
              {locations.locations.map((location, index) => (
                <tr
                  key={`${location.type}-${location.id}-${index}`}
                  className="border-t border-swu-border/60"
                >
                  <td className="px-2 py-1 text-swu-muted">
                    {locationTypeLabel(location.type)}
                  </td>
                  <td className="px-2 py-1">
                    <Link
                      to={
                        location.type === 'COLONY'
                          ? `/colonies?colony=${location.id}`
                          : location.type === 'TRADE_ACCOUNT'
                            ? `/trade?post=${location.id}`
                            : location.type === 'TRADE_OFFER'
                              ? '/trade?tab=offers'
                              : `/spacecraft/${location.id}`
                      }
                      className="text-swu-accent hover:underline"
                    >
                      <ShipName name={location.name} />
                    </Link>
                    {location.location && (
                      <span className="ml-2 text-[10px] text-swu-muted">
                        {location.location}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1 text-right font-mono">
                    {formatNumber(location.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-swu-border font-bold">
              <tr>
                <td className="px-2 py-1" colSpan={2}>{t('Summe')}</td>
                <td className="px-2 py-1 text-right font-mono">
                  {formatNumber(locations.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="p-2 text-swu-muted">{t('Ware auswählen.')}</p>
        )}
      </div>
    </div>
  );
}

function locationTypeLabel(type: CommodityLocationsOverviewDto['locations'][number]['type']) {
  if (type === 'COLONY') return t('Kolonie');
  if (type === 'TORPEDO_STORAGE') return t('Torpedolager');
  if (type === 'TRADE_ACCOUNT') return t('Warenkonto');
  if (type === 'TRADE_OFFER') return t('Angebotsreserve');
  return t('Schiff');
}

function Systems({ data }: { data: SystemCatalog }) {
  const [layerId, setLayerId] = useState(data.layers[0]?.id ?? null);
  const layer =
    data.layers.find((entry) => entry.id === layerId) ?? data.layers[0];

  return (
    <div className="max-w-3xl space-y-2">
      <h1 className="border border-swu-border bg-black/30 px-2 py-1 font-bold text-swu-primary">
        {t('Sternensysteme')}
      </h1>
      <label className="block text-sm text-swu-muted">
        {t('Kartenebene')}
        <select
          aria-label={t('Kartenebene')}
          value={layer?.id ?? ''}
          onChange={(event) => setLayerId(Number(event.target.value))}
          className="ml-2 border border-swu-border bg-swu-bg px-2 py-1 text-swu-text"
        >
          {data.layers.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <div className="overflow-auto border border-swu-border bg-black/30">
        <table className="w-full text-sm">
          <thead className="bg-swu-bg/60 text-left text-xs text-swu-muted">
            <tr>
              <th className="px-2 py-1">{t('System')}</th>
              <th className="px-2 py-1">{t('Koordinaten')}</th>
              <th className="px-2 py-1">{t('Typ')}</th>
              <th className="px-2 py-1">{t('Entdeckung')}</th>
            </tr>
          </thead>
          <tbody>
            {layer?.entries.map((entry, index) => (
              <tr
                key={entry.discovered ? entry.systemId : index}
                className="border-t border-swu-border/60"
              >
                {entry.discovered ? (
                  <>
                    <td className="px-2 py-1">
                      <Link
                        className="text-swu-accent hover:underline"
                        to={`/database/systems/${entry.systemId}`}
                      >
                        {entry.name}
                      </Link>
                    </td>
                    <td className="px-2 py-1 font-mono">
                      {entry.cx}:{entry.cy}
                    </td>
                    <td className="px-2 py-1">{entry.systemTypeName}</td>
                    <td className="px-2 py-1 font-mono text-xs text-swu-muted">
                      {new Date(entry.discoveredAt).toLocaleString(localeTag())}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-2 py-1">???</td>
                    <td className="px-2 py-1">???</td>
                    <td className="px-2 py-1">???</td>
                    <td className="px-2 py-1 text-swu-muted">---</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PlanetTypes({ data }: { data: PlanetTypes }) {
  return (
    <div className="max-w-3xl border border-swu-border bg-black/30">
      <h1 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
        {t('Planetentypen')}
      </h1>
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="p-2" />
            <th>{t('Beschreibung')}</th>
            <th>{t('Typ')}</th>
            <th className="p-2">{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((entry) => (
            <tr key={entry.key} className="border-t border-swu-border/60">
              {entry.discovered ? (
                <>
                  <td className="p-1">
                    <PlanetImg
                      classId={entry.classId}
                      name={entry.imageName}
                      objectType={entry.objectTypeId}
                      thumbnail
                      className="size-10 object-contain"
                    />
                  </td>
                  <td title={entry.description ?? undefined}>
                    <Link to={`/database/planet-types/${encodeURIComponent(entry.key)}`} className="text-swu-accent hover:underline">
                      {entry.name}
                    </Link>
                  </td>
                  <td>{entry.objectType}</td>
                  <td className="p-2 font-mono text-xs text-swu-muted">
                    {new Date(entry.discoveredAt!).toLocaleString(localeTag())}
                  </td>
                </>
              ) : (
                <>
                  <td />
                  <td>???</td>
                  <td />
                  <td className="p-2 text-swu-muted">---</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PrestigeHistory({ data }: { data: PrestigeHistory }) {
  return (
    <div className="max-w-5xl border border-swu-border bg-black/30">
      <div className="flex items-center gap-4 border-b border-swu-border px-2 py-1">
        <h1 className="font-bold text-swu-primary">{t('Ansehenshistorie')}</h1>
        <span className="font-mono text-sm text-swu-text">
          {t('Ansehen: {{prestige}}', { prestige: data.prestige })}
        </span>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="p-2">{t('Eintrag')}</th>
            <th className="w-44 p-2">{t('Datum')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.length ? (
            data.entries.map((entry) => (
              <tr key={entry.id} className="border-t border-swu-border/60">
                <td className="p-2">
                  <span
                    className={
                      entry.amount > 0 ? 'text-emerald-300' : 'text-red-300'
                    }
                  >
                    {t('{{value}}{{amount}} Ansehen', { value: entry.amount > 0 ? '+' : '', amount: entry.amount })}
                  </span>{' '}
                  {entry.description.replace(
                    /^[-+]?\d+ Ansehen(?: erhalten)?\s*/,
                    '',
                  )}
                </td>
                <td className="p-2 font-mono text-xs text-swu-muted">
                  {new Date(entry.createdAt).toLocaleString(localeTag())}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={2} className="p-2 text-swu-muted">
                {t('Keine Prestigeeinträge vorhanden')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function SystemTypes({ data }: { data: SystemTypes }) {
  return (
    <div className="max-w-3xl border border-swu-border bg-black/30">
      <h1 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
        {t('Sternensystemtypen')}
      </h1>
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="p-2" />
            <th>{t('Beschreibung')}</th>
            <th>{t('Seltenheit')}</th>
            <th>{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((entry) => (
            <tr
              key={entry.systemTypeId}
              className="border-t border-swu-border/60"
            >
              {entry.discovered ? (
                <>
                  <td className="p-1">
                    <img
                      src={systemTypeImage(entry.systemTypeId)}
                      alt=""
                      className="size-7"
                    />
                  </td>
                  <td>
                    <Link to={`/database/system-types/${entry.systemTypeId}`} className="text-swu-accent hover:underline">
                      {entry.name}
                    </Link>
                  </td>
                  <td>{rarity(entry.rarity!)}</td>
                  <td className="font-mono text-xs">
                    {new Date(entry.discoveredAt!).toLocaleString(localeTag())}
                  </td>
                </>
              ) : (
                <>
                  <td className="p-1">?</td>
                  <td>???</td>
                  <td>???</td>
                  <td>---</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
/** STU `regioninfo`: only a completed region cartography reveals a region. */
function Regions({ data }: { data: DatabaseRegionsDto }) {
  return (
    <div className="max-w-3xl border border-swu-border bg-black/30">
      <h1 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
        {t('Regionen')}
      </h1>
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="p-2">{t('Name')}</th>
            <th>{t('Beschreibung')}</th>
            <th>{t('Ebene')}</th>
            <th>{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((entry) => (
            <tr key={entry.regionId} className="border-t border-swu-border/60">
              {entry.discovered ? (
                <>
                  <td className="p-2">
                    <Link to={`/database/regions/${entry.regionId}`} className="text-swu-accent hover:underline">
                      {entry.name}
                    </Link>
                  </td>
                  <td>{entry.description || '—'}</td>
                  <td>{entry.layerName ?? t('Ebene {{layerId}}', { layerId: String(entry.layerId) })}</td>
                  <td className="font-mono text-xs">
                    {entry.discoveredAt ? new Date(entry.discoveredAt).toLocaleString(localeTag()) : '—'}
                  </td>
                </>
              ) : (
                <>
                  <td className="p-2">???</td>
                  <td>???</td>
                  <td>???</td>
                  <td>---</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NpcsAndAdmins({ data }: { data: NpcsAndAdmins }) {
  const section = (title: string, entries: NpcAdminEntry[]) => (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-swu-primary">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-swu-muted">{t('Keine Einträge.')}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => {
            const name = entry.displayName || entry.username;
            return (
              <div
                key={entry.id}
                className="flex items-center gap-2 border border-swu-border bg-black/30 p-2"
              >
                <PlayerAvatar
                  name={name}
                  avatar={entry.avatar}
                  faction={entry.faction}
                  decorative
                  className="size-10 text-sm"
                />
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/players/${entry.id}`}
                    className="block truncate text-swu-primary hover:text-swu-accent"
                  >
                    <PlayerName name={name} playerId={entry.id} />
                  </Link>
                  <span className="text-xs text-swu-muted">
                    {entry.factionName ?? t('Keine Fraktion')}
                  </span>
                </div>
                <PmLink playerId={entry.id} playerName={name} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="max-w-4xl space-y-4">
      {section('NPCs', data.npcs)}
      {section(t('Administratoren'), data.administrators)}
    </div>
  );
}

const SETTLER_PARAMS = ['page', 'sort', 'order', 'search'] as const;

function settlerQueryString(params: URLSearchParams) {
  const query = new URLSearchParams();
  for (const key of SETTLER_PARAMS) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  return query.toString();
}

function Settlers({ data }: { data: DatabaseSettlerListDto }) {
  const [params, setParams] = useSearchParams();
  const sort = (params.get('sort') as DatabaseSettlerSortField | null) ?? 'id';
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const search = params.get('search') ?? '';
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  const sortBy = (field: DatabaseSettlerSortField) =>
    update({
      sort: field,
      order: sort === field && order === 'asc' ? 'desc' : 'asc',
      page: null,
    });
  const header = (field: DatabaseSettlerSortField, label: string) => (
    <th
      className="px-2 py-1"
      aria-sort={sort === field ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" onClick={() => sortBy(field)} className="hover:text-swu-accent">
        {label}
        {sort === field && (order === 'asc' ? ' ▲' : ' ▼')}
      </button>
    </th>
  );
  return (
    <div className="max-w-4xl space-y-2">
      <form
        className="flex flex-wrap items-center gap-2 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('search');
          update({ search: String(value ?? '').trim() || null, page: null });
        }}
      >
        <input
          key={search}
          name="search"
          type="search"
          defaultValue={search}
          aria-label={t('Siedler suchen')}
          placeholder={t('Name oder Siedler-Id')}
          className="border border-swu-border bg-swu-bg px-2 py-1 text-swu-text"
        />
        <button type="submit" className="border border-swu-border px-2 py-1 hover:text-swu-accent">
          {t('Suchen')}
        </button>
        {search && (
          <button
            type="button"
            onClick={() => update({ search: null, page: null })}
            className="text-xs text-swu-muted hover:text-swu-accent"
          >
            {t('Suche zurücksetzen')}
          </button>
        )}
        <span className="text-xs text-swu-muted">{t('{{total}} Siedler', { total: data.total })}</span>
      </form>
      <div className="overflow-auto border border-swu-border bg-black/30">
        <table className="w-full text-sm">
          <thead className="bg-swu-bg/60 text-left text-xs text-swu-muted">
            <tr>
              <th className="px-2 py-1">
                <span className="sr-only">{t('Avatar')}</span>
              </th>
              {header('id', t('Id'))}
              <th className="px-2 py-1">{t('Siedler')}</th>
              {header('faction', t('Fraktion'))}
              {header('alliance', t('Allianz'))}
              <th className="px-2 py-1">
                <span className="sr-only">{t('Nachricht')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((row) => (
              <tr key={row.id} className="border-t border-swu-border/60">
                <td className="px-2 py-1">
                  <PlayerAvatar
                    name={row.displayName || row.username}
                    avatar={row.avatar}
                    faction={row.faction}
                    decorative
                    className="size-8"
                  />
                </td>
                <td className="px-2 py-1 font-mono">{row.id}</td>
                <td className="px-2 py-1">
                  <Link to={`/players/${row.id}`} className="text-swu-primary hover:text-swu-accent">
                    <PlayerName name={row.displayName || row.username} playerId={row.id} />
                  </Link>
                </td>
                <td className="px-2 py-1">{row.factionName}</td>
                <td className="px-2 py-1">
                  {row.alliance ? (
                    <Link
                      to={`/alliances/${row.alliance.id}`}
                      className="hover:text-swu-accent"
                      style={{ color: row.alliance.color ?? undefined }}
                    >
                      {row.alliance.name}
                    </Link>
                  ) : (
                    <span className="text-swu-muted">—</span>
                  )}
                </td>
                <td className="px-2 py-1">
                  <PmLink playerId={row.id} playerName={row.displayName || row.username} />
                </td>
              </tr>
            ))}
            {!data.entries.length && (
              <tr>
                <td colSpan={6} className="px-2 py-2 text-swu-muted">
                  {t('Keine Siedler gefunden.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PageNumbers
          page={data.page}
          totalPages={data.pageCount}
          onPage={(page) => update({ page: page > 1 ? String(page) : null })}
        />
      </div>
    </div>
  );
}
function RankingHeader({ data }: { data: RankingDetail }) {
  return (
    <>
      <h1 className="border border-swu-border bg-black/30 px-2 py-1 font-bold text-swu-primary">
        {data.title}
      </h1>
      {data.description?.map((paragraph) => (
        <p key={paragraph} className="text-sm text-swu-muted">
          {paragraph}
        </p>
      ))}
    </>
  );
}
function RankingView({ data }: { data: RankingDetail }) {
  if (data.kind === 'trade-posts') {
    return (
      <div className="max-w-3xl space-y-2">
        <RankingHeader data={data} />
        <Table
          headers={['#', t('Handelsposten'), t('Handelsnetz'), data.metricLabel]}
          rows={data.entries.map((entry) => [entry.rank, entry.postName, entry.networkName, entry.score])}
        />
      </div>
    );
  }
  return (
    <div className="max-w-3xl space-y-2">
      <RankingHeader data={data} />
      <Table
        headers={
          data.anonymous
            ? ['#', t('Fraktion'), data.metricLabel, t('Schiffe')]
            : ['#', t('Commander'), data.metricLabel]
        }
        rows={data.entries.map((entry) =>
          data.anonymous
            ? [entry.rank, entry.faction ?? t('Unbekannt'), entry.score, entry.shipCount ?? 0]
            : [
                entry.rank,
                <span className="inline-flex items-center gap-2">
                  <PlayerAvatar
                    name={entry.username ?? ''}
                    avatar={entry.avatar}
                    faction={entry.faction}
                    decorative
                    className="size-8"
                  />
                  <PlayerName name={entry.username} />
                  {entry.userId != null && (
                    <PmLink
                      playerId={entry.userId}
                      playerName={entry.username ?? ''}
                      className="align-middle"
                    />
                  )}
                </span>,
                entry.scoredAt ? (
                  <span title={formatDateTime(entry.scoredAt)}>{entry.score}</span>
                ) : (
                  entry.score
                ),
              ],
        )}
      />
      <p className="text-sm text-swu-muted">
        {t('Dein Punktestand: {{value}}', { value: data.currentUser
          ? t('{{score}} (Platz {{rank}})', { score: data.currentUser.score, rank: data.currentUser.rank })
          : '0' })}
      </p>
    </div>
  );
}
function ShipClasses({
  data,
  station = false,
}: {
  data: ShipClasses;
  station?: boolean;
}) {
  return (
    <div className="max-w-2xl border border-swu-border bg-black/30">
      <h1 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
        {station ? t('Stationsrümpfe') : t('Schiffsrümpfe')}
      </h1>
      <p className="border-b border-swu-border px-2 py-1 text-xs text-swu-muted">
        {t('Katalogfortschritt: {{discovered}} / {{total}}', { discovered: data.discovered, total: data.total })}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-swu-muted">
            <th className="px-2 py-1">{t('Beschreibung')}</th>
            <th>{t('Entdeckung')}</th>
          </tr>
        </thead>
        <tbody>
          {data.entries.map((entry) => (
            <tr key={entry.key} className="border-t border-swu-border/60">
              <td className="px-2 py-1">
                {entry.discovered ? (
                  <Link
                    to={`/database/${station ? 'station-classes' : 'ship-classes'}/${encodeURIComponent(entry.key)}`}
                    className="flex items-center gap-2 text-swu-accent hover:underline"
                  >
                    <img src={shipImage(entry.id, entry.key)} alt="" className="w-[100px] object-contain" />
                    {entry.name}
                  </Link>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className="inline-block w-[100px]" aria-hidden="true" />
                    ???
                  </span>
                )}
              </td>
              <td>
                {entry.discoveredAt
                  ? new Date(entry.discoveredAt).toLocaleString(localeTag())
                  : '---'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: Array<Array<React.ReactNode>>;
}) {
  return (
    <div className="overflow-auto border border-swu-border bg-black/30">
      <table className="w-full text-sm">
        <thead className="bg-swu-bg/60 text-left text-xs text-swu-muted">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-2 py-1">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-swu-border/60">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-2 py-1">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function titleFor(view: View) {
  return (
    {
      settlers: t('Siedlerliste'),
      rankings: t('Ranglisten'),
      'system-types': t('Sternensystemtypen'),
      regions: t('Regionen'),
      systems: t('Sternensysteme'),
      'ship-classes': t('Schiffsrümpfe'),
      'station-classes': t('Stationsrümpfe'),
      'planet-types': t('Planetentypen'),
      'prestige-history': t('Ansehenshistorie'),
      'commodity-overview': t('Warenübersicht'),
      'trade-posts': t('Handelsstationen'),
      'rpg-ships': t('RPG-Schiffe'),
      npcs: t('NPCs & Administratoren'),
      crew: t('Crew'),
      'crew-species-moderation': t('Crew-Moderation'),
      statistics: t('Statistiken'),
    } as Record<View, string>
  )[view];
}
export function rarity(value: string) {
  return (
    (
      {
        COMMON: t('Häufig'),
        BINARY: t('Binär'),
        UNCOMMON: t('Ungewöhnlich'),
        RARE: t('Selten'),
        VERY_RARE: t('Sehr selten'),
      } as Record<string, string>
    )[value] ?? value
  );
}
