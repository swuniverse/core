import { useCallback, useState } from 'react';
import type { TradeLicenseMenuDto } from '@swuniverse/shared';
import { commodityImage } from '../../lib/assets';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { ShipName } from '../ShipName';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const headingClass =
  'border-y border-swu-border bg-black/30 px-3 py-1 text-center font-bold text-swu-primary';
const linkClass = 'text-swu-accent hover:underline disabled:opacity-40';

type Payment =
  | { method: 'ship'; payShipId: number }
  | { method: 'account'; accountPostId: number };

/**
 * STU trademenu.twig ("Lizenz erwerben") and ship/trademenupayment.twig: the
 * license purchase a ship without license sees in the trade transfer menu.
 */
export function TradeLicensePurchase({
  tradePostId,
  shipId,
  onChanged,
}: {
  tradePostId: number;
  shipId: number;
  onChanged: () => void;
}) {
  const [menu, setMenu] = useState<TradeLicenseMenuDto | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMenu(
        await api.get<TradeLicenseMenuDto>(
          `/trade/posts/${tradePostId}/license-menu?shipId=${shipId}`,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Lizenzdaten konnten nicht geladen werden'),
      );
    }
  }, [tradePostId, shipId]);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const pay = async (payment: Payment) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/trade/posts/${tradePostId}/licenses`, {
        ...payment,
        shipId,
      });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Kauf fehlgeschlagen'));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const errorLine = error && (
    <p role="alert" className="px-3 py-2 text-red-300">
      {error}
    </p>
  );
  if (!menu)
    return (
      errorLine || (
        <p className="p-3 text-swu-muted">{t('Lizenzdaten werden geladen...')}</p>
      )
    );
  const condition = menu.condition;

  if (!choosing || !condition) {
    return (
      <>
        {menu.description && (
          <p className="whitespace-pre-line px-3 py-2">{menu.description}</p>
        )}
        {condition ? (
          <section aria-label={t('Lizenz erwerben')}>
            <h3 className={headingClass}>{t('Lizenz erwerben')}</h3>
            <div className="space-y-2 px-3 py-2">
              <p>
                {t('Um an diesem Posten Handel betreiben zu können ist eine Lizenz nötig. Die Gebühr für eine {{durationDays}} Tage gültige Lizenz beträgt:', { durationDays: condition.durationDays })}
                <br />
                {formatNumber(condition.amount)} {condition.commodityName}
              </p>
              <p>
                {t('Diese Gebühr kann entweder über ein bereits bestehendes Warenkonto an einem anderen Posten oder aus dem Frachtraum des Schiffes beglichen werden.')}
              </p>
              <button
                type="button"
                onClick={() => setChoosing(true)}
                className="border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10"
              >
                {t('Bezahlmethode wählen')}
              </button>
            </div>
          </section>
        ) : (
          <section aria-label={t('Lizenzerwerb nicht möglich')}>
            <h3 className={headingClass}>{t('Lizenzerwerb nicht möglich')}</h3>
            <p className="px-3 py-2">
              {t('Dieser Handelsposten hat noch keine Gebühren für den Lizenzerwerb eingestellt.')}
            </p>
          </section>
        )}
        {errorLine}
      </>
    );
  }

  const rejection = menu.purchase.rejection;
  return (
    <>
      <div className="space-y-2 px-3 py-2">
        <p>
          {t('Es werden nur angedockte Schiffe/Konten aufgelistet auf denen genug Waren vorhanden sind um die Gebühr zu begleichen.')}
        </p>
        <p className="flex items-center gap-1">
          <img
            src={commodityImage(condition.commodityId)}
            alt={condition.commodityName}
            title={condition.commodityName}
            className="size-5"
          />
          {t('{{amount}} für {{durationDays}} Tage.', { amount: formatNumber(condition.amount), durationDays: condition.durationDays })}
        </p>
      </div>
      <section aria-label={t('Bezahlmethode wählen')}>
        <h3 className={headingClass}>{t('Bezahlmethode wählen')}</h3>
        {rejection && <p className="px-3 py-2 text-amber-200">{rejection}</p>}
        <div className="grid grid-cols-2 gap-2 px-3 py-2">
          <div>
            <strong>{t('Angedockte Schiffe')}</strong>
            {menu.purchase.payShips.map((ship) => (
              <span key={ship.id}>
                {' '}
                -{' '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void pay({ method: 'ship', payShipId: ship.id })
                  }
                  className={linkClass}
                >
                  <ShipName name={ship.name} />
                </button>
              </span>
            ))}
          </div>
          <div>
            <strong>{t('Warenkonten')}</strong>
            {/* The server lists accounts even when the ship itself cannot buy; STU offers none then. */}
            {!rejection &&
              menu.accounts.map((account) => (
                <span key={account.tradePostId}>
                  {' '}
                  -{' '}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void pay({
                        method: 'account',
                        accountPostId: account.tradePostId,
                      })
                    }
                    className={linkClass}
                  >
                    {account.tradePostName}
                  </button>
                </span>
              ))}
          </div>
        </div>
      </section>
      {errorLine}
    </>
  );
}
