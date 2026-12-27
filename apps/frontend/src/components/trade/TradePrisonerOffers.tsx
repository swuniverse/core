import { useCallback, useState } from 'react';
import { PRISONER_COMMODITY_ID, type TradePrisonerOffersDto } from '@swuniverse/shared';
import { commodityImage } from '../../lib/assets';
import { api } from '../../services/api';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Standing offers for the commodity "Gefangener": the supply post of the own faction pays prestige, the Hutt post credits.
 * They show only while the player owns a prisoner; accepting takes one from the trade account of that post.
 */
export function TradePrisonerOffers({ foreign }: { foreign: boolean }) {
  const [data, setData] = useState<TradePrisonerOffersDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get<TradePrisonerOffersDto>('/trade/prisoner-offers'));
    } catch {
      setData(null);
    }
  }, []);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const redeem = async (postId: number) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      setNotice((await api.post<{ message: string }>(`/trade/prisoner-offers/${postId}/redeem`, {})).message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Übergabe fehlgeschlagen'));
    } finally {
      setBusy(false);
      await load();
    }
  };

  const offers = (data?.offers ?? []).filter((offer) => (offer.recipient === 'HUTT') === foreign);
  if (!offers.length && !notice) return null;
  return (
    <section aria-label={t('Gefangener')} className="space-y-1 border border-swu-border bg-black/30 p-2">
      <h2 className="flex items-center gap-1.5 text-sm font-bold">
        <img src={commodityImage(PRISONER_COMMODITY_ID)} alt="" className="size-5 object-contain" />
        {t('Gefangener')}
      </h2>
      {notice && <p role="status" className="text-green-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {offers.map((offer) => (
        <div key={offer.tradePostId} className="flex flex-wrap items-center justify-between gap-2 border-t border-swu-border/60 pt-1">
          <span>
            {t('{{recipientName}} ({{tradePostName}}) zahlt für 1 Gefangenen {{rewardLabel}}', { recipientName: offer.recipientName, tradePostName: offer.tradePostName, rewardLabel: offer.rewardLabel })}
            <span className="ml-2 text-swu-muted">{t('Im Warenkonto: {{inAccount}}', { inAccount: offer.inAccount })}</span>
            {!offer.hasLicense && <span className="ml-2 text-amber-200">{t('Handelslizenz erforderlich')}</span>}
            {offer.hasLicense && offer.inAccount < 1 && <span className="ml-2 text-swu-muted">{t('Lagere den Gefangenen zuerst in dein Warenkonto am Posten ein.')}</span>}
          </span>
          <button
            type="button"
            className={buttonClass}
            aria-label={t('Gefangenen an {{recipientName}} übergeben', { recipientName: offer.recipientName })}
            disabled={busy || !offer.hasLicense || offer.inAccount < 1}
            onClick={() => void redeem(offer.tradePostId)}
          >
            {t('Übergeben')}
          </button>
        </div>
      ))}
    </section>
  );
}
