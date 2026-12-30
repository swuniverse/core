import { ShipFacts } from './ShipFacts';
import { useCallback, useState, type ReactElement } from 'react';
import type { TradeFactionShopDto } from '@swuniverse/shared';
import { commodityImage, shipImage } from '../../lib/assets';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { TradePrisonerOffers } from './TradePrisonerOffers';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';
/** A listed ship that is not for sale yet: the button looks like the others, but grey. */
const lockedButtonClass = 'cursor-not-allowed border border-swu-border px-2 py-0.5 text-swu-muted opacity-60';

/** Prestige shop of the faction trade posts: standard-fit ships; the bigger classes are listed but not buyable yet. */
const SECTIONS: Array<{ category: string; title: string }> = [
  { get category() { return t('Zivil'); }, get title() { return t('Zivile Schiffe (Personenfähren, Kolonieschiffe)'); } },
  { get category() { return t('Frachter'); }, get title() { return t('Frachter'); } },
  { get category() { return t('Jäger'); }, get title() { return t('Jäger'); } },
  { get category() { return t('Korvette'); }, get title() { return t('Korvetten'); } },
  { get category() { return t('Fregatte'); }, get title() { return t('Fregatten'); } },
  { get category() { return t('Zerstörer'); }, get title() { return t('Zerstörer'); } },
  { get category() { return t('Kreuzer'); }, get title() { return t('Kreuzer'); } },
];
const sectionIndex = (category: string) => {
  const index = SECTIONS.findIndex((section) => section.category === category);
  return index === -1 ? SECTIONS.length : index;
};

/** 1 Credit = 10 Ansehen; Credits werden aufgerundet. */
const creditPrice = (prestige: number) => Math.ceil(prestige / 10);

export function TradeFactionShop({
  foreign = false,
  credits = false,
  onToggleCredits,
  creditBalance = 0,
  onBought,
}: { foreign?: boolean; credits?: boolean; onToggleCredits?: () => void; creditBalance?: number; onBought?: () => void } = {}) {
  const payCredits = foreign && credits;
  const [shop, setShop] = useState<TradeFactionShopDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setShop(await api.get<TradeFactionShopDto>('/trade/faction-shop'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Schiffsangebote konnten nicht geladen werden'));
    }
  }, []);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const buy = async (postId: number, key: string) => {
    setBusy(true);
    setNotice(null);
    try {
      setNotice((await api.post<{ message: string }>(`/trade/faction-shop/${postId}/ships/${key}/buy`, payCredits ? { payWith: 'CREDITS' } : {})).message);
      setError(null);
      await load();
      onBought?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Kauf fehlgeschlagen'));
    } finally {
      setBusy(false);
    }
  };

  const posts = shop?.posts.filter((post) => post.foreign === foreign) ?? [];
  if (!shop) return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">{t('Schiffsangebote werden geladen...')}</p>;
  return (
    <section aria-label={t('Fraktionsschiffe')} className="space-y-3">
      <TradePrisonerOffers foreign={foreign} />
      <h2 className="text-sm font-bold">{foreign ? t('Herrenlose Schiffe') : t('Fraktionsschiffe')}</h2>
      {foreign ? (
        <p className="text-swu-primary">{t('Wir haben ein paar prächtige Schiffe bergen können, wie wärs - schau dich einmal um, vielleicht gefällt dir ja eines davon')}</p>
      ) : (
        <p>{t('Dein Ansehen:')}{' '}<strong>{formatNumber(shop.prestige)}</strong>{t('. Gekaufte Schiffe werden in Standardkonfiguration am Handelsposten bereitgestellt.')}</p>
      )}
      {notice && <p role="status" className="text-green-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {posts.map((post) => (
        <div key={post.tradePostId} className="space-y-1">
          <h3 className="font-bold">{post.tradePostName} <span className="text-swu-muted">({post.factionName})</span></h3>
          {!post.hasLicense && <p className="text-amber-200">{t('Für den Kauf ist eine Handelslizenz für diesen Posten erforderlich.')}</p>}
          <table className="w-full">
            <thead>
              <tr className="text-left text-swu-muted"><th>{t('Schiff')}</th><th>{t('Klasse')}</th><th>
                {foreign && onToggleCredits ? (
                  <button
                    type="button"
                    onClick={onToggleCredits}
                    title={t('Klicken, um die Währung zu wechseln (1 Credit = 10 Ansehen, aufgerundet)')}
                    className="font-bold hover:text-swu-accent"
                  >
                    {t('Preis | {{value}}', { value: credits ? t('Credits') : t('Ansehen') })}
                  </button>
                ) : t('Preis')}
              </th><th /></tr>
            </thead>
            <tbody>
              {[...post.ships].sort((a, b) => sectionIndex(a.category) - sectionIndex(b.category)).flatMap((ship, shipIndex, ordered) => {
                const key = `${post.tradePostId}-${ship.shipClassKey}`;
                const plan = ship.buildplan;
                const rows: ReactElement[] = [];
                if (shipIndex === 0 || ordered[shipIndex - 1].category !== ship.category) {
                  rows.push(
                    <tr key={`${key}-section`}>
                      <td colSpan={4} className="border-b border-t border-swu-border pt-2 font-bold text-swu-primary">
                        {SECTIONS.find((section) => section.category === ship.category)?.title ?? ship.category}
                      </td>
                    </tr>,
                  );
                }
                rows.push(
                  <tr key={key}>
                    <td>
                      <button
                        type="button"
                        className="flex items-center gap-2 text-left hover:text-swu-accent"
                        aria-expanded={open === key}
                        onClick={() => setOpen(open === key ? null : key)}
                      >
                        {plan && <img src={shipImage(plan.shipClassId, plan.shipClassKey)} alt="" className="h-10 w-14 object-contain" />}
                        <span>
                          {ship.shipClassName}
                          {ship.delivery === 'HULL' && (
                            <span className="block text-swu-muted">{t('Rumpf ins Warenkonto: per Frachter zur Kolonie bringen und dort starten')}</span>
                          )}
                        </span>
                      </button>
                    </td>
                    <td>{ship.category}</td>
                    <td>{payCredits ? t('{{value}} Credits', { value: formatNumber(creditPrice(ship.price)) }) : t('{{price}} Ansehen', { price: formatNumber(ship.price) })}</td>
                    <td>
                      <button
                        type="button"
                        className={ship.available ? buttonClass : lockedButtonClass}
                        title={ship.available ? undefined : t('Noch nicht erhältlich')}
                        disabled={busy || !ship.available || !post.hasLicense || !ship.buildplanName || (payCredits ? creditBalance < creditPrice(ship.price) : shop.prestige < ship.price)}
                        onClick={() => void buy(post.tradePostId, ship.shipClassKey)}
                      >
                        {t('Kaufen')}
                      </button>
                    </td>
                  </tr>,
                );
                if (open === key && plan) {
                  rows.push(
                    <tr key={`${key}-plan`}>
                      <td colSpan={4} className="bg-black/30 p-2">
                        <div className="flex flex-wrap gap-1" aria-label={t('Konfiguration')}>
                          {plan.modules.map((module, index) => (
                            <img key={`${module.commodityId}-${index}`} src={commodityImage(module.commodityId)} alt={module.name} title={module.name} className="size-8 object-contain" />
                          ))}
                        </div>
                        <div className="mt-1 text-swu-muted"><ShipFacts plan={plan} /></div>
                      </td>
                    </tr>,
                  );
                }
                return rows;
              })}
            </tbody>
          </table>
        </div>
      ))}
      {!posts.length && <p className="text-swu-muted">{foreign ? t('Kein Hutten-Handelsposten verfügbar.') : t('Keine Versorgungsstelle deiner Fraktion verfügbar.')}</p>}
    </section>
  );
}
