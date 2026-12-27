import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TradeDroidMarketDto, TradeMarketDroidDto } from '@swuniverse/shared';
import { commodityImage } from '../../lib/assets';
import { formatDateTime, formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { NumberInput } from '../NumberInput';
import { PlayerName } from '../PlayerName';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const POSITION_LABELS: Record<string, string> = {
  get CAPTAIN() { return t('Captain'); }, get COMMAND() { return t('Kommando'); }, get SECURITY() { return t('Sicherheit'); }, get SCIENCE() { return t('Wissenschaft'); }, get TECHNICAL() { return t('Technik'); }, get NAVIGATION() { return t('Navigation'); },
};

const currencyName = (droid: TradeMarketDroidDto) => droid.currency?.commodityName ?? t('Ansehen');

function Skills({ droid }: { droid: TradeMarketDroidDto }) {
  return <>{droid.skills.map((skill) => `${POSITION_LABELS[skill.position] ?? skill.position} ${formatNumber(skill.expertise)}`).join(', ')}</>;
}

function Price({ droid }: { droid: TradeMarketDroidDto }) {
  return (
    <span className="flex items-center gap-1.5">
      {droid.currency && <img src={commodityImage(droid.currency.commodityId)} alt="" className="size-5 object-contain" />}
      {droid.amount > 0 ? `${formatNumber(droid.amount)} ${currencyName(droid)}` : <>{t('Kein Gebot')}{' '}<span className="text-swu-muted">({currencyName(droid)})</span></>}
    </span>
  );
}

function Bidder({ bidder }: { bidder: TradeMarketDroidDto['bidder'] }) {
  return bidder ? (
    <Link to={`/players/${bidder.id}`} className="text-swu-accent hover:underline"><PlayerName name={bidder.name} /></Link>
  ) : (
    <span className="text-swu-muted">—</span>
  );
}

const headCell = 'px-2 py-1';

/** „Droiden-Handel“: STU `ShowOrionSlaveTrade`, auctions for single experienced droids at the Hutt post. */
export function TradeDroidMarket() {
  const [data, setData] = useState<TradeDroidMarketDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get<TradeDroidMarketDto>('/trade/droid-market'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Der Droiden-Handel konnte nicht geladen werden'));
    }
  }, []);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const bid = async (id: number, amount: number) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      setNotice((await api.post<{ message: string }>(`/trade/droid-market/${id}/bid`, { amount })).message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gebot fehlgeschlagen'));
    } finally {
      setBusy(false);
      await load();
    }
  };

  if (!data) {
    return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">{t('Droiden-Handel wird geladen...')}</p>;
  }
  if (!data.hasLicense) {
    return <p className="max-w-5xl border border-swu-border bg-black/30 p-2 text-swu-muted">{t('Handelslizenz beim Hutten-Kartell erforderlich')}</p>;
  }
  return (
    <section aria-label={t('Droiden-Handel')} className="max-w-5xl border border-swu-border bg-black/30">
      <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">{t('Droiden-Handel ·')}{' '}{data.tradePostName}</h2>
      <p className="px-2 py-1 text-swu-muted">
        {t('Dein Gebot wird sofort abgebucht. Wirst du überboten, bekommst du es zurück. Ersteigerte Droiden holt ein Schiff am Handelsposten über das Handelsmenü ab.')}
      </p>
      {notice && <p role="status" className="px-2 py-1 text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="px-2 py-1 text-red-300">{error}</p>}
      {data.auctions.length === 0 ? (
        <p className="p-2 text-swu-muted">{t('Derzeit stehen keine Droiden zum Verkauf.')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="text-left text-swu-muted">
              <tr>
                <th className={headCell}>{t('Droide')}</th>
                <th className={headCell}>{t('Erfahrung')}</th>
                <th className={headCell}>{t('Höchstgebot')}</th>
                <th className={headCell}>{t('Höchstbietender')}</th>
                <th className={headCell}>{t('Endet')}</th>
                <th className={headCell}>{t('Dein Gebot')}</th>
              </tr>
            </thead>
            <tbody>
              {data.auctions.map((auction) => (
                <AuctionRow
                  // A new highest bid resets the suggested amount.
                  key={`${auction.id}:${auction.amount}`}
                  auction={auction}
                  available={(auction.currency ? data.account.find((row) => row.commodityId === auction.currency?.commodityId)?.amount : data.prestige) ?? 0}
                  busy={busy}
                  onBid={(amount) => void bid(auction.id, amount)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.sold.length > 0 && (
        <details className="border-t border-swu-border">
          <summary className="cursor-pointer px-2 py-1 font-bold text-swu-primary">{t('Ersteigerte Droiden (letzte 14 Tage)')}</summary>
          <ul>
            {data.sold.map((sale) => (
              <li key={sale.id} className="flex flex-wrap gap-x-2 border-t border-swu-border/60 px-2 py-1">
                <span className="flex items-center gap-1.5"><img src={sale.portraitUrl} width={20} height={20} alt="" />{sale.name} ({sale.rankLabel})</span>
                <span>{t('an')}{' '}<Bidder bidder={sale.bidder} />{' '}{t('für {{amount}} {{sale}}', { amount: formatNumber(sale.amount), sale: currencyName(sale) })}</span>
                <span className="text-swu-muted">{formatDateTime(sale.soldAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function AuctionRow({
  auction,
  available,
  busy,
  onBid,
}: {
  auction: TradeDroidMarketDto['auctions'][number];
  available: number;
  busy: boolean;
  onBid: (amount: number) => void;
}) {
  const [amount, setAmount] = useState(auction.amount + 1);
  return (
    <tr className="border-t border-swu-border/60 align-top">
      <td className="px-2 py-1">
        <span className="flex items-center gap-1.5">
          <img src={auction.portraitUrl} width={26} height={26} alt="" />
          <span>{auction.name} <span className="text-swu-muted">({auction.rankLabel})</span></span>
        </span>
      </td>
      <td className="px-2 py-1"><Skills droid={auction} /></td>
      <td className="px-2 py-1"><Price droid={auction} /></td>
      <td className="px-2 py-1">{auction.isOwnBid ? <span className="text-emerald-300">{t('Du')}</span> : <Bidder bidder={auction.bidder} />}</td>
      <td className="px-2 py-1">{formatDateTime(auction.endsAt)}</td>
      <td className="px-2 py-1">
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            onBid(amount);
          }}
        >
          <NumberInput
            aria-label={t('Gebot für {{name}}', { name: auction.name })}
            min={auction.amount + 1}
            value={amount || ''}
            onChange={(event) => setAmount(Number(event.target.value))}
            className="w-20 border border-swu-border bg-swu-bg px-1 py-0.5 text-center"
          />
          <button
            type="submit"
            aria-label={t('Auf {{name}} bieten', { name: auction.name })}
            disabled={busy || !Number.isInteger(amount) || amount <= auction.amount}
            className="border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('Bieten')}
          </button>
        </form>
        <span className="text-swu-muted">{t('Verfügbar: {{available}} {{auction}}', { available: formatNumber(available), auction: currencyName(auction) })}</span>
      </td>
    </tr>
  );
}
