import { useCallback, useState } from 'react';
import type { BasicTradeItemDto, BasicTradeOverviewDto } from '@swuniverse/shared';
import { commodityImage, npcTradeNetworkImage } from '../../lib/assets';
import { useAuthStore } from '../../stores/auth.store';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { BasicTradeLineChart } from './BasicTradeLineChart';
import { Location } from './TradeAccountBox';
import { TradeFactionShop } from './TradeFactionShop';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

export const BASIC_TRADE_LIMIT_KEY = 'swu.basicTradeChartLimit';
const LIMITS = [5, 10, 25, 50, 100];
const NETWORK_NAMES: Record<number, string> = { get 1() { return t('Imperium'); }, get 2() { return t('Rebellenallianz'); } };
const LICENSE_REQUIRED: Record<string, string> = {
  get REBEL_ALLIANCE() { return t('Handelslizenz bei der Rebellen-Versorgungsstelle erforderlich'); },
  get GALACTIC_EMPIRE() { return t('Handelslizenz bei der imperialen Versorgungsstelle erforderlich'); },
};
const LICENSE_REQUIRED_FALLBACK =
  'Der Handel an der Versorgungsstelle ist nur mit einer gültigen Lizenz an einem NPC-Handelsposten deines Fraktionsnetzes möglich.';
const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

const WELCOME_TEXT = `Willkommen in der Versorgungsstelle, hier bieten wir Ihnen günstige Basisrohstoffe zum Selbstkostenpreis, um den Aufbau Ihrer Kolonie zu beschleunigen.
Später kaufen wir auch Ihre Überschüsse ab. Nur zu, bedienen Sie sich.
Wenn Ihr Ansehen steigt, können Sie auch Schiffe bei uns erstehen.
Nehmen Sie sich Zeit und sehen Sie sich in Ruhe um.`;

function storedLimit(): number {
  try {
    const value = Number(localStorage.getItem(BASIC_TRADE_LIMIT_KEY));
    return LIMITS.includes(value) ? value : 25;
  } catch {
    return 25;
  }
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** „Versorgungsstelle“: Aurodium for goods at licensed NPC posts, with rate charts. */
export function BasicTradeTab() {
  const [limit, setLimit] = useState(storedLimit);
  const [overview, setOverview] = useState<BasicTradeOverviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const faction = useAuthStore((state) => state.user?.faction);
  const avatar = faction === 'REBEL_ALLIANCE' ? npcTradeNetworkImage(2) : faction === 'GALACTIC_EMPIRE' ? npcTradeNetworkImage(1) : null;

  const load = useCallback(async () => {
    try {
      setOverview(await api.get<BasicTradeOverviewDto>(`/trade/basic?limit=${limit}`));
    } catch (err) {
      setError(errorText(err, t('Versorgungsstelle konnte nicht geladen werden')));
    }
  }, [limit]);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const changeLimit = (value: number) => {
    setLimit(value);
    try {
      localStorage.setItem(BASIC_TRADE_LIMIT_KEY, String(value));
    } catch {
      // The limit is a convenience; trading works without storage.
    }
  };

  const trade = async (direction: 'buy' | 'sell', postId: number, item: BasicTradeItemDto) => {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.post<{ message: string }>(`/trade/basic/${direction}`, { postId, rateId: item.rateId });
      setNotice(result.message);
    } catch (err) {
      setError(errorText(err, t('Handel fehlgeschlagen')));
    } finally {
      await load();
      setPending(false);
    }
  };

  if (!overview) {
    return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">{t('Versorgungsstelle wird geladen...')}</p>;
  }
  if (overview.accounts.length === 0) {
    return <p className="max-w-5xl border border-swu-border bg-black/30 p-2 text-swu-muted">{LICENSE_REQUIRED[faction ?? ''] ?? t(LICENSE_REQUIRED_FALLBACK)}</p>;
  }
  return (
    <div className="max-w-5xl space-y-2">
      <header className="flex items-start gap-3 border border-swu-border bg-black/30 p-3">
        {avatar && <img src={avatar} alt="" className="size-16 shrink-0 object-contain" />}
        <p className="whitespace-pre-line text-swu-primary">
          {t(WELCOME_TEXT)}
        </p>
      </header>
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {overview.accounts.map((account) => (
        <section key={account.tradePostId} aria-label={account.tradePostName} className="border border-swu-border bg-black/30">
          <h2 className="flex justify-between border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
            <span>{account.tradePostName}</span>
            <span className="font-mono text-swu-muted">{t('Credits: {{aurodium}}', { aurodium: formatNumber(account.aurodium) })}</span>
          </h2>
          <table className="w-full">
            <tbody>
              {account.items.map((item) => (
                <tr key={item.commodityId} className="border-t border-swu-border/60">
                  <td className="px-2 py-1">
                    <span className="flex items-center gap-2">
                      <img src={commodityImage(item.commodityId)} alt="" className="size-6 object-contain" />
                      {item.commodityName}
                      <span className="text-swu-muted">({formatNumber(item.stored)})</span>
                    </span>
                  </td>
                  <td className="px-2 py-1">{t('1 Credit → {{buyValue}}', { buyValue: formatNumber(item.buyValue) })}</td>
                  <td className="px-2 py-1">
                    <button
                      type="button"
                      aria-label={t('{{commodityName}} kaufen', { commodityName: item.commodityName })}
                      disabled={pending || account.aurodium < 1}
                      onClick={() => void trade('buy', account.tradePostId, item)}
                      className={buttonClass}
                    >
                      {t('Kaufen')}
                    </button>
                  </td>
                  <td className="px-2 py-1">{t('{{sellValue}} → 1 Credit', { sellValue: formatNumber(item.sellValue) })}</td>
                  <td className="px-2 py-1">
                    <button
                      type="button"
                      aria-label={t('{{commodityName}} verkaufen', { commodityName: item.commodityName })}
                      disabled={pending || item.stored < item.sellValue}
                      onClick={() => void trade('sell', account.tradePostId, item)}
                      className={buttonClass}
                    >
                      {t('Verkaufen')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="grid grid-cols-[auto_1fr_auto_1fr] gap-x-2 border-t border-swu-border px-2 py-1">
            <dt className="text-swu-muted">{t('Lagerraum')}</dt>
            <dd className={`font-mono ${account.storage.isOverStorage ? 'text-red-400' : 'text-emerald-400'}`}>
              {formatNumber(account.storage.occupied)} / {formatNumber(account.storage.limit)}
            </dd>
            <dt className="text-swu-muted">{t('Standort')}</dt>
            <dd><Location location={account.location} /></dd>
          </dl>
        </section>
      ))}
      {overview.charts.length > 0 && (
        <section aria-label={t('Kursverlauf')} className="space-y-2">
          <label className="flex items-center gap-2">
            <span className="text-swu-muted">{t('Letzte Kurse')}</span>
            <select
              value={limit}
              onChange={(event) => changeLimit(Number(event.target.value))}
              className="border border-swu-border bg-swu-bg px-1 py-0.5"
            >
              {LIMITS.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {overview.charts.map((chart) => (
              <BasicTradeLineChart
                key={`${chart.networkId}-${chart.commodityId}`}
                chart={chart}
                title={`${chart.commodityName} · ${NETWORK_NAMES[chart.networkId] ?? t('Netz {{networkId}}', { networkId: chart.networkId })}`}
              />
            ))}
          </div>
        </section>
      )}
      <TradeFactionShop />
    </div>
  );
}
