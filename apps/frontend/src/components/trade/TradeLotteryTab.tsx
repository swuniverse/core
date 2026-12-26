import { PlayerName } from '../PlayerName';
import { useCallback, useState, type FormEvent } from 'react';
import type { TradeLotteryDto } from '@swuniverse/shared';
import { formatNumber } from '../../lib/format';
import { api } from '../../services/api';
import { NumberInput } from '../NumberInput';
import { useLiveEffect } from '../../hooks/use-live-effect';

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
      setError(errorText(err, 'Sabacc konnte nicht geladen werden'));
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
      setError(errorText(err, 'Karten konnten nicht gekauft werden'));
    } finally {
      setPending(false);
    }
  };

  if (!lottery) {
    return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-swu-muted">Sabacc wird geladen...</p>;
  }
  if (!lottery.hasLicense) {
    return <p className="max-w-5xl border border-swu-border bg-black/30 p-2 text-swu-muted">{lottery.notice}</p>;
  }
  const valid = Number.isInteger(amount) && amount >= 1;
  return (
    <div className="max-w-3xl space-y-2">
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <section aria-label={`Sabacc ${lottery.period}`} className="border border-swu-border bg-black/30">
        <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">
          Sabacc beim Hutten-Kartell · Zeitraum {lottery.period}
        </h2>
        <div className="space-y-0.5 p-2">
          <p>Gezogene Karten: <span className="font-mono">{formatNumber(lottery.tickets)}</span></p>
          <p>Karten auf deiner Hand: <span className="font-mono">{formatNumber(lottery.ownTickets)}</span></p>
          <p>Aktuelle Gewinnchance: <span className="font-mono">{lottery.winChancePercent === null ? '-' : `${lottery.winChancePercent} %`}</span></p>
          <p>Möglicher Jackpot: <span className="font-mono">{formatNumber(lottery.jackpot)}</span> Credits</p>
        </div>
        <p className="whitespace-pre-line px-2 text-swu-muted">
          {lottery.tickets === 0 && 'Wir warten noch auf Spieler. '}
          Am Monatsersten erfolgt das Turnier im Hinterzimmer und eine Karte gewinnt.
          {'\n'}Möchtest du mit einsteigen? Eine Karte kostet 1 Credit.
          {'\n\n'}Sei kein Ewok - spiel mit. Vielleicht gewinnst du sogar ein Schiff.
        </p>
          <form onSubmit={(event) => void buy(event)} className="flex flex-wrap items-center gap-2 p-2">
            <span className="text-swu-muted">
              Credits am {lottery.tradePostName}: <span className="font-mono">{formatNumber(lottery.aurodium)}</span>
            </span>
            <label className="flex items-center gap-1">
              <span>Anzahl Karten</span>
              <NumberInput
                min={1}
                max={lottery.aurodium || undefined}
                value={amount || ''}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="w-20 border border-swu-border bg-swu-bg px-1 py-0.5 text-center"
              />
            </label>
            <button type="submit" disabled={pending || !valid} className={buttonClass}>Karten kaufen</button>
          </form>
      </section>
      {lottery.lastDraw && (
        <section aria-label={`Letzte Ziehung ${lottery.lastDraw.period}`} className="border border-swu-border bg-black/30 p-2">
          <h2 className="font-bold text-swu-primary">Letzte Ziehung · Zeitraum {lottery.lastDraw.period}</h2>
          <p>
            {lottery.lastDraw.winner
              ? <>Gewinner: <PlayerName name={lottery.lastDraw.winner.username} /> – {formatNumber(lottery.lastDraw.jackpot)} Credits aus {formatNumber(lottery.lastDraw.tickets)} Karten</>
              : `Noch nicht gezogen – ${formatNumber(lottery.lastDraw.tickets)} Karten im Spiel`}
          </p>
          <p className="text-swu-muted">Deine Karten: {formatNumber(lottery.lastDraw.ownTickets)}</p>
        </section>
      )}
      {lottery.history.length > 0 && (
        <section aria-label="Vergangene Ziehungen" className="max-w-xs border border-swu-border bg-black/30">
          <h2 className="border-b border-swu-border px-2 py-1 font-bold text-swu-primary">Vergangene Ziehungen</h2>
          <table className="w-full">
            <thead>
              <tr className="text-left text-swu-muted">
                <th className="px-2 py-0.5 font-normal">Zeitraum</th>
                <th className="px-2 py-0.5 text-right font-normal">Karten im Spiel</th>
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
