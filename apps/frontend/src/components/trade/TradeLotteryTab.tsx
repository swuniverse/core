import { PlayerName } from '../PlayerName';
import { useCallback, useState, type FormEvent } from 'react';
import type { TradeLotteryDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { NumberInput } from '../NumberInput';
import { useLiveEffect } from '../../hooks/use-live-effect';
import { t } from '../../lib/i18n';

const buttonClass =
  'border border-swu-accent px-2 py-0.5 text-swu-accent hover:bg-swu-accent/10 disabled:cursor-not-allowed disabled:opacity-40';

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** „Sabacc“: STU `ShowLottery`, run by the Hutt Cartel. Drawn on the first of each month. */
export function TradeLotteryTab() {
  const [lottery, setLottery] = useState<TradeLotteryDto | null>(null);
  const [amount, setAmount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      setLottery(await api.get<TradeLotteryDto>('/trade/lottery'));
    } catch (err) {
      setError(errorText(err, t('Sabacc konnte nicht geladen werden')));
    }
  }, []);

  useLiveEffect(() => {
    void load();
  }, [load]);

  const buy = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      setNotice((await api.post<{ message: string }>('/trade/lottery/tickets', { amount })).message);
      await load();
    } catch (err) {
      setError(errorText(err, t('Karten konnten nicht gekauft werden')));
    } finally {
      setPending(false);
    }
  };

  if (!lottery) {
    return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">{t('Sabacc wird geladen...')}</p>;
  }
  if (!lottery.hasLicense) {
    return <p className="max-w-5xl border border-swu-border bg-black/30 p-2 text-swu-muted">{lottery.notice}</p>;
  }
  const valid = Number.isInteger(amount) && amount >= 1;
  return (
    <div className="max-w-3xl space-y-2">
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <section aria-label={t('Sabacc {{period}}', { period: lottery.period })} className="border border-swu-border bg-black/30">
        <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
          {t('Sabacc beim Hutten-Kartell · Zeitraum {{period}}', { period: lottery.period })}
        </h2>
        <div className="space-y-0.5 p-2">
          <p>{t('Gezogene Karten:')}{' '}<span className="font-mono">{formatNumber(lottery.tickets)}</span></p>
          <p>{t('Karten auf deiner Hand:')}{' '}<span className="font-mono">{formatNumber(lottery.ownTickets)}</span></p>
          <p>{t('Aktuelle Gewinnchance:')}{' '}<span className="font-mono">{lottery.winChancePercent === null ? '-' : `${lottery.winChancePercent} %`}</span></p>
          <p>{t('Möglicher Jackpot:')}{' '}<span className="font-mono">{formatNumber(lottery.jackpot)}</span>{' '}{t('Credits')}</p>
        </div>
        <p className="whitespace-pre-line px-2 text-swu-muted">
          {lottery.tickets === 0 && `${t('Wir warten noch auf Spieler.')} `}
          {t('Am Monatsersten erfolgt das Turnier im Hinterzimmer und eine Karte gewinnt.\nMöchtest du mit einsteigen? Eine Karte kostet 1 Credit.\n\nSei kein Ewok - spiel mit. Vielleicht gewinnst du sogar ein Schiff.')}
        </p>
          <form onSubmit={(event) => void buy(event)} className="flex flex-wrap items-center gap-2 p-2">
            <span className="text-swu-muted">
              {t('Credits am')}{' '}{lottery.tradePostName}: <span className="font-mono">{formatNumber(lottery.aurodium)}</span>
            </span>
            <label className="flex items-center gap-1">
              <span>{t('Anzahl Karten')}</span>
              <NumberInput
                min={1}
                max={lottery.aurodium || undefined}
                value={amount || ''}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="w-20 border border-swu-border bg-swu-bg px-1 py-0.5 text-center"
              />
            </label>
            <button type="submit" disabled={pending || !valid} className={buttonClass}>{t('Karten kaufen')}</button>
          </form>
      </section>
      {lottery.lastDraw && (
        <section aria-label={t('Letzte Ziehung {{period}}', { period: lottery.lastDraw.period })} className="border border-swu-border bg-black/30 p-2">
          <h2 className="font-bold text-swu-primary">{t('Letzte Ziehung · Zeitraum {{period}}', { period: lottery.lastDraw.period })}</h2>
          <p>
            {lottery.lastDraw.winner
              ? <>{t('Gewinner:')}{' '}<PlayerName name={lottery.lastDraw.winner.username} />{' '}{t('– {{jackpot}} Credits aus {{tickets}} Karten', { jackpot: formatNumber(lottery.lastDraw.jackpot), tickets: formatNumber(lottery.lastDraw.tickets) })}</>
              : t('Noch nicht gezogen – {{tickets}} Karten im Spiel', { tickets: formatNumber(lottery.lastDraw.tickets) })}
          </p>
          <p className="text-swu-muted">{t('Deine Karten: {{ownTickets}}', { ownTickets: formatNumber(lottery.lastDraw.ownTickets) })}</p>
        </section>
      )}
      {lottery.history.length > 0 && (
        <section aria-label={t('Vergangene Ziehungen')} className="max-w-xs border border-swu-border bg-black/30">
          <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">{t('Vergangene Ziehungen')}</h2>
          <table className="w-full">
            <thead>
              <tr className="text-left text-swu-muted">
                <th className="px-2 py-0.5 font-normal">{t('Zeitraum')}</th>
                <th className="px-2 py-0.5 text-right font-normal">{t('Karten im Spiel')}</th>
              </tr>
            </thead>
            <tbody>
              {lottery.history.map((entry) => (
                <tr key={entry.period} className="border-t border-swu-border/60">
                  <td className="px-2 py-0.5">{entry.period}</td>
                  <td className="px-2 py-0.5 text-right font-mono">{formatNumber(entry.tickets)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
