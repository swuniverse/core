import { PmLink } from '../components/PmLink';
import { ShipName } from '../components/ShipName';
import { PlayerName } from '../components/PlayerName';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type {
  SpaceLocationDto,
  TradeOverviewDto,
  TradePostListItemDto,
} from '@swuniverse/shared';
import { PageHeader, type PageHeaderSegment } from '../components/PageHeader';
import { TradeLicensePanel } from '../components/trade/TradeLicensePanel';
import { BasicTradeTab } from '../components/trade/BasicTradeTab';
import { TradeMarketTab } from '../components/trade/TradeMarketTab';
import { TradeOffersTab } from '../components/trade/TradeOffersTab';
import { TradeDealsTab } from '../components/trade/TradeDealsTab';
import { TradeDroidMarket } from '../components/trade/TradeDroidMarket';
import { TradeLotteryTab } from '../components/trade/TradeLotteryTab';
import { TradeAccountBox } from '../components/trade/TradeAccountBox';
import { formatNumber } from '../lib/format';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

type TradeTab = 'accounts' | 'offers' | 'basic' | 'deals' | 'sabacc' | 'droids';

type CommodityName = { id: number; name: string };

const TABS: { key: TradeTab; label: string }[] = [
  { key: 'accounts', get label() { return t('Warenkonten'); } },
  { key: 'offers', get label() { return t('Meine Angebote'); } },
  { key: 'basic', get label() { return t('Versorgungsstelle'); } },
  { key: 'deals', get label() { return t('Hutten-Deals'); } },
  { key: 'sabacc', get label() { return t('Sabacc'); } },
  { key: 'droids', get label() { return t('Droiden-Handel'); } },
];

function locationLink(location: SpaceLocationDto) {
  if (location.scope === 'GALAXY') {
    const { layerId } = location;
    return (
      <Link
        to={`/starmap?layer=${layerId}&x=${location.x}&y=${location.y}`}
        className="text-swu-accent hover:underline"
      >
        {t('Ebene {{layerId}} {{x}}:{{y}}', { layerId, x: location.x, y: location.y })}
      </Link>
    );
  }
  return (
    <span>
      {t('System {{systemId}} {{x}}:{{y}}', { systemId: location.systemId, x: location.x, y: location.y })}
    </span>
  );
}

function PostLocation({ post }: { post: TradePostListItemDto }) {
  if (!post.location) return <span className="text-swu-muted">{t('Unbekannt')}</span>;
  return locationLink(post.location);
}

export function TradePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [posts, setPosts] = useState<TradePostListItemDto[] | null>(null);
  const [overview, setOverview] = useState<TradeOverviewDto | null>(null);
  const [commodities, setCommodities] = useState<CommodityName[]>([]);
  const [error, setError] = useState<string | null>(null);

  const tabParam = searchParams.get('tab');
  // Without a tab the page starts with all offers, like STU.
  const tab = TABS.find((entry) => entry.key === tabParam)?.key ?? null;
  const selectedPostId = Number(searchParams.get('post')) || null;
  const shipId = Number(searchParams.get('ship')) || null;

  useLiveEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get<TradePostListItemDto[]>('/trade/posts'),
      api.get<TradeOverviewDto>('/trade/overview'),
      api.get<CommodityName[]>('/database/commodities'),
    ])
      .then(([nextPosts, nextOverview, nextCommodities]) => {
        if (cancelled) return;
        setPosts(nextPosts);
        setOverview(nextOverview);
        setCommodities(nextCommodities);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : t('Handelsdaten konnten nicht geladen werden'),
          );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const reloadOverview = async () => {
    setOverview(await api.get<TradeOverviewDto>('/trade/overview'));
  };

  const commodityName = useMemo(() => {
    const names = new Map(commodities.map((entry) => [entry.id, entry.name]));
    return (id: number) => names.get(id) ?? t('Ware #{{id}}', { id });
  }, [commodities]);

  const selectedPost = posts?.find((post) => post.id === selectedPostId) ?? null;

  const select = (next: { tab?: TradeTab; post?: number | null }) => {
    const params = new URLSearchParams(searchParams);
    if (next.tab) params.set('tab', next.tab);
    if (next.post === null) {
      params.delete('post');
      params.delete('ship');
    }
    else if (next.post !== undefined) {
      params.set('post', String(next.post));
      params.delete('tab');
    }
    setSearchParams(params);
  };

  const segments: PageHeaderSegment[] = [{ label: t('Handel'), to: '/trade' }];
  if (selectedPost) {
    segments.push({ label: selectedPost.name });
  } else if (tab) {
    segments.push({ label: TABS.find((entry) => entry.key === tab)!.label });
  }

  return (
    <main className="space-y-2 text-xs">
      <PageHeader segments={segments} />
      <nav className="flex gap-1 max-lg:flex-wrap" aria-label={t('Handelsbereiche')} data-tutorial="trade-tabs">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            aria-pressed={tab === entry.key}
            onClick={() => select({ tab: entry.key, post: null })}
            className={`border px-3 py-1 ${
              tab === entry.key
                ? 'border-swu-accent bg-black/40 text-swu-primary'
                : 'border-swu-border bg-black/20 text-swu-muted hover:text-swu-text'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </nav>
      {error ? (
        <p role="alert" className="text-red-300">{error}</p>
      ) : !posts || !overview ? (
        <p className="text-swu-muted">{t('Handelsdaten werden geladen...')}</p>
      ) : selectedPost ? (
        <PostInfo
          post={selectedPost}
          overview={overview}
          commodityName={commodityName}
          shipId={shipId}
          onBack={() => select({ tab: 'accounts', post: null })}
        />
      ) : tab === 'basic' ? (
        <BasicTradeTab />
      ) : tab === 'deals' ? (
        <TradeDealsTab />
      ) : tab === 'sabacc' ? (
        <TradeLotteryTab />
      ) : tab === 'droids' ? (
        <TradeDroidMarket />
      ) : tab === 'offers' ? (
        <TradeOffersTab />
      ) : tab === 'accounts' ? (
        <AccountsTab
          overview={overview}
          commodityName={commodityName}
          onSelect={(id) => select({ post: id })}
          onChanged={reloadOverview}
        />
      ) : (
        <TradeMarketTab />
      )}
    </main>
  );
}

function AccountsTab({
  overview,
  commodityName,
  onSelect,
  onChanged,
}: {
  overview: TradeOverviewDto;
  commodityName: (id: number) => string;
  onSelect: (postId: number) => void;
  onChanged: () => Promise<void>;
}) {
  if (overview.accountBoxes.length === 0) {
    return (
      <p className="border border-swu-border bg-black/30 p-2 text-swu-muted">
        {t('Du besitzt keine Warenkonten.')}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {overview.accountBoxes.map((box) => (
        <TradeAccountBox
          key={box.tradePostId}
          box={box}
          ships={overview.spacecraft.filter((ship) => ship.tradePostId === box.tradePostId)}
          commodityName={commodityName}
          onSelect={onSelect}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
}

function PostInfo({
  post,
  overview,
  commodityName,
  shipId,
  onBack,
}: {
  post: TradePostListItemDto;
  overview: TradeOverviewDto;
  commodityName: (id: number) => string;
  shipId: number | null;
  onBack: () => void;
}) {
  const ships = overview.spacecraft.filter((ship) => ship.tradePostId === post.id);
  const stock = overview.accounts.filter(
    (account) => account.tradePostId === post.id && account.amount > 0,
  );
  return (
    <section className="max-w-3xl border border-swu-border bg-black/30">
      <h2 className="flex justify-between border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
        <span>{t('Posteninfo: {{name}}', { name: post.name })}</span>
        <button type="button" onClick={onBack} className="text-swu-accent hover:underline">
          {t('Zurück')}
        </button>
      </h2>
      <dl className="grid grid-cols-[10rem_1fr] gap-x-2 gap-y-1 p-2">
        <dt className="text-swu-muted">{t('Beschreibung')}</dt>
        <dd>{post.description || '—'}</dd>
        <dt className="text-swu-muted">{t('Handelsnetz')}</dt>
        <dd>{t('Netz {{networkId}}', { networkId: post.networkId })}</dd>
        <dt className="text-swu-muted">{t('Betreiber')}</dt>
        <dd>
          <PlayerName name={post.owner?.name ?? t('Verlassen')} />
          {post.owner && <PmLink playerId={post.owner.id} playerName={post.owner.name} className="ml-1 align-middle" />}
        </dd>
        <dt className="text-swu-muted">{t('Ort')}</dt>
        <dd>
          <PostLocation post={post} />
        </dd>
        <dt className="text-swu-muted">{t('Stufe')}</dt>
        <dd>{post.level}</dd>
        <dt className="text-swu-muted">{t('Lagerlimit')}</dt>
        <dd className="font-mono">{formatNumber(post.storageLimit)}</dd>
        <dt className="text-swu-muted">{t('Transferkapazität')}</dt>
        <dd className="font-mono">{formatNumber(post.transferCapacity)}</dd>
        <dt className="text-swu-muted">{t('Warenkonto')}</dt>
        <dd>
          {post.licenseStatus === 'ACCOUNT'
            ? stock.length === 0
              ? t('Vorhanden, leer')
              : stock
                  .map((row) => `${commodityName(row.commodityId)} ${formatNumber(row.amount)}`)
                  .join(', ')
            : t('Keines')}
        </dd>
        <dt className="text-swu-muted">{t('Eigene Schiffe vor Ort')}</dt>
        <dd>
          {ships.length === 0 ? (
            '—'
          ) : (
            <ul>
              {ships.map((ship) => (
                <li key={ship.spacecraftId}>
                  <Link
                    to={`/spacecraft/${ship.spacecraftId}`}
                    className="text-swu-accent hover:underline"
                  >
                    <ShipName name={ship.spacecraftName} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>
      <TradeLicensePanel tradePostId={post.id} shipId={shipId} />
    </section>
  );
}
