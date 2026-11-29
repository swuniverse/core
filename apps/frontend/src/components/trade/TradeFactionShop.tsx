import { useCallback, useEffect, useState } from 'react';
import type { TradeFactionShopDto } from '@swuniverse/shared';
import { commodityImage, shipImage } from '../../lib/assets';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';

const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

/** Prestige shop of the faction trade posts: standard-fit fighters and corvettes. */
export function TradeFactionShop() {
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
      setError(err instanceof Error ? err.message : 'Schiffsangebote konnten nicht geladen werden');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const buy = async (postId: number, key: string) => {
    setBusy(true);
    setNotice(null);
    try {
      setNotice((await api.post<{ message: string }>(`/trade/faction-shop/${postId}/ships/${key}/buy`, {})).message);
      setError(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kauf fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  if (!shop) return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">Schiffsangebote werden geladen...</p>;
  return (
    <section aria-label="Fraktionsschiffe" className="space-y-3">
      <h2 className="text-sm font-bold">Fraktionsschiffe</h2>
      <p>Dein Prestige: <strong>{formatNumber(shop.prestige)}</strong>. Gekaufte Schiffe werden in Standardkonfiguration am Handelsposten bereitgestellt.</p>
      {notice && <p role="status" className="text-green-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {shop.posts.map((post) => (
        <div key={post.tradePostId} className="space-y-1">
          <h3 className="font-bold">{post.tradePostName} <span className="text-swu-muted">({post.factionName})</span></h3>
          {!post.hasLicense && <p className="text-amber-200">Für den Kauf ist eine Handelslizenz für diesen Posten erforderlich.</p>}
          <table className="w-full">
            <thead>
              <tr className="text-left text-swu-muted"><th>Schiff</th><th>Klasse</th><th>Preis</th><th /></tr>
            </thead>
            <tbody>
              {post.ships.flatMap((ship) => {
                const key = `${post.tradePostId}-${ship.shipClassKey}`;
                const plan = ship.buildplan;
                const rows = [
                  <tr key={key}>
                    <td>
                      <button
                        type="button"
                        className="flex items-center gap-2 text-left hover:text-swu-accent"
                        aria-expanded={open === key}
                        onClick={() => setOpen(open === key ? null : key)}
                      >
                        {plan && <img src={shipImage(plan.shipClassId, plan.shipClassKey)} alt="" className="h-10 w-14 object-contain" />}
                        {ship.shipClassName}
                      </button>
                    </td>
                    <td>{ship.category}</td>
                    <td>{formatNumber(ship.price)} Prestige</td>
                    <td>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy || !post.hasLicense || !ship.buildplanName || shop.prestige < ship.price}
                        onClick={() => void buy(post.tradePostId, ship.shipClassKey)}
                      >
                        Kaufen
                      </button>
                    </td>
                  </tr>,
                ];
                if (open === key && plan) {
                  rows.push(
                    <tr key={`${key}-plan`}>
                      <td colSpan={4} className="bg-black/30 p-2">
                        <div className="flex flex-wrap gap-1" aria-label="Konfiguration">
                          {plan.modules.map((module, index) => (
                            <img key={`${module.commodityId}-${index}`} src={commodityImage(module.commodityId)} alt={module.name} title={module.name} className="size-8 object-contain" />
                          ))}
                        </div>
                        <ul className="mt-1 text-swu-muted">
                          {plan.modules.map((module, index) => <li key={`${module.commodityId}-${index}-n`}>{module.name}</li>)}
                        </ul>
                        <div className="text-swu-muted">Crew: min. {plan.crew} / max. {plan.crewMax}</div>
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
      {!shop.posts.length && <p className="text-swu-muted">Keine Versorgungsstelle deiner Fraktion verfügbar.</p>}
    </section>
  );
}
