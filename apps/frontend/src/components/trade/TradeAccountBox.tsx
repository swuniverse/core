import { useState } from 'react';
import { ShipName } from '../ShipName';
import { Link } from 'react-router-dom';
import type {
  SpaceLocationDto,
  TradeAccountBoxDto,
  TradeOfferDto,
  TradePostSpacecraftDto,
} from '@swuniverse/shared';
import { commodityImage, npcTradeNetworkImage, shipImage } from '../../lib/assets';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { TradeLicensePanel } from './TradeLicensePanel';
import { TradeNetworkTransferDialog } from './TradeNetworkTransferDialog';
import { NewOfferDialog } from './TradeOffersTab';
import { ShoutboxBox } from './ShoutboxBox';
import { t } from '../../lib/i18n';

const linkClass = 'text-swu-accent hover:underline';
const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function Location({ location }: { location: SpaceLocationDto | null }) {
  if (!location) return <span className="text-swu-muted">{t('Unbekannt')}</span>;
  if (location.scope === 'GALAXY') {
    return (
      <Link to={`/starmap?layer=${location.layerId}&x=${location.x}&y=${location.y}`} className={linkClass}>
        {t('Ebene {{layerId}} {{x}}:{{y}}', { layerId: location.layerId, x: location.x, y: location.y })}
      </Link>
    );
  }
  return <span>{t('System {{systemId}} {{x}}:{{y}}', { systemId: location.systemId, x: location.x, y: location.y })}</span>;
}

/** STU title: where on the map the post is; inside a system, where the system is. */
function galaxyPosition(location: SpaceLocationDto | null): string {
  if (!location) return '';
  if (location.scope === 'GALAXY') return ` ${location.x}|${location.y}`;
  return location.galaxyX != null && location.galaxyY != null ? ` ${location.galaxyX}|${location.galaxyY}` : '';
}

type Panel = 'ships' | 'shoutbox' | 'license' | 'rename' | null;

/** STU `tradeAccounts.twig`: one account box with its goods workflow. */
export function TradeAccountBox({
  box,
  ships,
  commodityName,
  onSelect,
  onChanged,
}: {
  box: TradeAccountBoxDto;
  ships: TradePostSpacecraftDto[];
  commodityName: (id: number) => string;
  onSelect: (postId: number) => void;
  onChanged: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [goodsMenu, setGoodsMenu] = useState<number | null>(null);
  const [dialog, setDialog] = useState<{ kind: 'offer' | 'transfer'; commodityId: number } | null>(null);
  const [offersOf, setOffersOf] = useState<{ commodityId: number; offers: TradeOfferDto[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(box.name);

  const toggle = (next: Panel) => setPanel((current) => (current === next ? null : next));
  const fail = (err: unknown, fallback: string) => setError(errorText(err, fallback));

  const loadOffers = async (commodityId: number) => {
    setError(null);
    try {
      const mine = await api.get<TradeOfferDto[]>('/trade/offers/mine');
      setOffersOf({
        commodityId,
        offers: mine.filter((o) => o.tradePostId === box.tradePostId && o.offeredCommodityId === commodityId),
      });
    } catch (err) {
      fail(err, t('Angebote konnten nicht geladen werden'));
    }
  };

  const withdraw = async (offer: TradeOfferDto) => {
    setError(null);
    try {
      const result = await api.delete<{ message: string }>(`/trade/offers/${offer.id}`);
      setNotice(result.message);
      await loadOffers(offer.offeredCommodityId);
      await onChanged();
    } catch (err) {
      fail(err, t('Angebot konnte nicht zurückgezogen werden'));
    }
  };

  const rename = async () => {
    setError(null);
    try {
      await api.patch(`/trade/posts/${box.tradePostId}`, { name });
      setNotice(t('Der Name des Handelspostens wurde geändert'));
      setPanel(null);
      await onChanged();
    } catch (err) {
      fail(err, t('Umbenennen fehlgeschlagen'));
    }
  };

  const done = async (message: string) => {
    setDialog(null);
    setNotice(message);
    await onChanged();
  };

  const networkIcon = box.isNpcPost ? npcTradeNetworkImage(box.networkId) : null;
  const stockAmount = (id: number) => box.stock.find((s) => s.commodityId === id)?.amount ?? 0;
  const goods = (
    entries: TradeAccountBoxDto['stock'],
    label: string,
    onPick: (commodityId: number) => void,
  ) => (
    <div className="border-t border-swu-border/60 px-2 py-1 lg:border-l lg:border-t-0">
      <div className="font-bold">{label}</div>
      <div className="flex flex-wrap gap-1">
        {entries.length === 0 && <span className="text-swu-muted">—</span>}
        {entries.map((entry) => (
          <button
            key={entry.commodityId}
            type="button"
            aria-label={`${label} ${commodityName(entry.commodityId)}`}
            onClick={() => onPick(entry.commodityId)}
            className="flex items-center gap-1 border border-swu-border/60 px-1 hover:border-swu-accent"
          >
            <img src={commodityImage(entry.commodityId)} alt="" className="h-6 w-6 object-contain" />
            <span className="font-mono">{formatNumber(entry.amount)}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <section aria-label={t('Warenkonto {{name}}', { name: box.name })} className="border border-swu-border bg-black/30">
      <h2 className="relative border-b border-swu-border px-24 py-1 text-center font-bold text-swu-primary">
        <button type="button" onClick={() => onSelect(box.tradePostId)} className={linkClass}>{box.name}</button>
        {galaxyPosition(box.location)}
        {box.isOwner && <button type="button" onClick={() => toggle('rename')} className={`${linkClass} absolute right-2 top-1 font-normal`}>{t('Umbenennen')}</button>}
      </h2>
      {notice && <p role="status" className="px-2 py-1 text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="px-2 py-1 text-red-300">{error}</p>}
      {panel === 'rename' && (
        <div className="flex items-end gap-2 border-b border-swu-border/60 px-2 py-1">
          <label className="flex flex-col">
            <span className="text-swu-muted">{t('Name')}</span>
            <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} className="border border-swu-border bg-swu-bg px-1 py-0.5" />
          </label>
          <button type="button" onClick={() => void rename()} className={buttonClass}>{t('Speichern')}</button>
        </div>
      )}
      <div className="lg:grid lg:grid-cols-[10rem_1fr_1fr_24rem]">
        <div className="flex items-center justify-center p-2">
          {box.station && (
            <img src={shipImage(box.station.shipClassId, box.station.shipClassKey)} alt="" className="max-h-28 max-w-full object-contain" />
          )}
        </div>
        {goods(box.stock, t('Waren lagernd'), (id) => { setGoodsMenu(goodsMenu === id ? null : id); setNotice(null); })}
        {goods(box.offerStock, t('Waren in Angeboten'), (id) => { setNotice(null); void loadOffers(id); })}
        <dl className="grid grid-cols-[10rem_1fr] content-start gap-x-2 gap-y-1 border-t border-swu-border/60 px-2 py-1 lg:border-l lg:border-t-0">
          <dt className="text-swu-muted">{t('Standort')}</dt>
          <dd className="flex gap-2">
            <Location location={box.location} />
            <button type="button" onClick={() => toggle('ships')} className={linkClass}>{t('Schiffe vor Ort')}</button>
          </dd>
          <dt className="text-swu-muted">{t('Handelsnetz')}</dt>
          <dd className="flex items-center gap-2">
            {networkIcon && <img src={networkIcon} alt="" className="h-5 w-5 object-contain" />}
            <span>{box.networkName}</span>
            <button type="button" onClick={() => toggle('shoutbox')} className={linkClass}>{t('Schwarzes Brett')}</button>
          </dd>
          {box.transferCapacity && (
            <>
              <dt className="text-swu-muted">{t('Transferkapazität')}</dt>
              <dd>{t('{{free}} ({{capacity}} pro Tag)', { free: formatNumber(box.transferCapacity.free), capacity: formatNumber(box.transferCapacity.capacity) })}</dd>
            </>
          )}
          <dt className="text-swu-muted">{t('Lagerraum')}</dt>
          <dd>
            <span className={box.storage.isOverStorage ? 'text-red-400' : 'text-emerald-400'}>{formatNumber(box.storage.occupied)}</span>
            {` ${t('({{limit}} pro Siedler)', { limit: formatNumber(box.storage.limit) })}`}
          </dd>
          <dt className="text-swu-muted">{t('Ausgestellte Lizenzen')}</dt>
          <dd className="flex gap-2">
            <span>{formatNumber(box.issuedLicenseCount)}</span>
            {/* Opens the existing license admin (lists licensees); a dedicated list follows with tmw-AUD-10. */}
            <button type="button" onClick={() => toggle('license')} className={linkClass}>{t('Liste anzeigen')}</button>
          </dd>
          <dt className="text-swu-muted">{t('Handelslizenz Gebühren')}</dt>
          <dd>
            <button type="button" onClick={() => toggle('license')} className={linkClass}>
              {box.isOwner ? t('Bearbeiten') : t('Anzeigen')}
            </button>
          </dd>
        </dl>
      </div>
      {goodsMenu !== null && (
        <div className="flex gap-3 px-2 pb-1">
          <span>{commodityName(goodsMenu)}:</span>
          <button type="button" className={linkClass} onClick={() => { setDialog({ kind: 'offer', commodityId: goodsMenu }); setGoodsMenu(null); }}>
            {t('Angebot erstellen')}
          </button>
          {box.isNpcPost && (
            <button type="button" className={linkClass} onClick={() => { setDialog({ kind: 'transfer', commodityId: goodsMenu }); setGoodsMenu(null); }}>
              {t('Transferieren')}
            </button>
          )}
        </div>
      )}
      {offersOf && (
        <div className="px-2 pb-1">
          <div className="text-swu-muted">{t('Eigene Angebote: {{commodityId}}', { commodityId: commodityName(offersOf.commodityId) })}</div>
          {offersOf.offers.length === 0 && <p className="text-swu-muted">{t('Keine Angebote.')}</p>}
          {offersOf.offers.map((offer) => (
            <div key={offer.id} className="flex items-center gap-2">
              <span>
                {t('{{offeredAmount}} {{offeredCommodityName}} gegen {{wantedAmount}} {{wantedCommodityName}} ({{offerCount}}×, Reserve {{reservedAmount}})', { offeredAmount: formatNumber(offer.offeredAmount), offeredCommodityName: offer.offeredCommodityName, wantedAmount: formatNumber(offer.wantedAmount), wantedCommodityName: offer.wantedCommodityName, offerCount: offer.offerCount, reservedAmount: formatNumber(offer.reservedAmount) })}
              </span>
              <button type="button" onClick={() => void withdraw(offer)} className={buttonClass}>{t('Zurückziehen')}</button>
            </div>
          ))}
        </div>
      )}
      {panel === 'ships' && (
        <ul className="border-t border-swu-border/60 px-2 py-1">
          {ships.length === 0 && <li className="text-swu-muted">{t('Keine eigenen Schiffe vor Ort.')}</li>}
          {ships.map((ship) => (
            <li key={ship.spacecraftId}>
              <Link to={`/spacecraft/${ship.spacecraftId}`} className={linkClass}><ShipName name={ship.spacecraftName} /></Link>
            </li>
          ))}
        </ul>
      )}
      {panel === 'shoutbox' && <ShoutboxBox networkId={box.networkId} />}
      {panel === 'license' && <TradeLicensePanel tradePostId={box.tradePostId} shipId={null} />}
      {dialog?.kind === 'offer' && (
        <NewOfferDialog
          initial={{ tradePostId: box.tradePostId, commodityId: dialog.commodityId }}
          onClose={() => setDialog(null)}
          onCreated={done}
        />
      )}
      {dialog?.kind === 'transfer' && (
        <TradeNetworkTransferDialog
          tradePostId={box.tradePostId}
          commodityId={dialog.commodityId}
          commodityName={commodityName(dialog.commodityId)}
          stock={stockAmount(dialog.commodityId)}
          onClose={() => setDialog(null)}
          onTransferred={done}
        />
      )}
    </section>
  );
}
