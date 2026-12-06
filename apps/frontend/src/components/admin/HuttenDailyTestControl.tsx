import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { getErrorMessage } from '../../lib/errors';

type HuttenClock = { simulated: boolean; day: string | null; now: string; realNow: string; enabled: boolean };

/** Nur zum Testen (lokal): Datum für den Auftrag des Hutten setzen und den Tick-Lauf dafür starten. In Produktion blendet sich die Konsole aus. */
export function HuttenDailyTestControl() {
  const [clock, setClock] = useState<HuttenClock | null>(null);
  const [date, setDate] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .get<HuttenClock>('/hutten-daily/admin/clock')
      .then(setClock)
      .catch(() => undefined);
  }, []);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Aktion fehlgeschlagen'));
    }
  };

  const setDay = (day: string | null) =>
    run(async () => {
      setClock(await api.post<HuttenClock>('/hutten-daily/admin/clock', { date: day }));
      setMessage(day ? `Datum gesetzt: ${day}` : 'Echte Zeit');
    });

  const runDaily = () =>
    run(async () => {
      const res = await api.post<HuttenClock & { result: string }>('/hutten-daily/admin/run-daily', {});
      setClock(res);
      setMessage(res.result);
    });

  if (!clock?.enabled) return null;

  return (
    <div className="rounded-lg border border-swu-border bg-swu-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-lg font-semibold text-swu-text">Auftrag des Hutten: Testdatum</div>
          <p className="mt-1 text-sm text-swu-muted">
            Setzt das Datum nur für den Hutten-Auftrag (lokal, nicht in Produktion). Die Uhr startet um 03:00
            des Tages und läuft weiter. Danach „Tick-Lauf" auslösen, um abzuwickeln und zu ziehen.
          </p>
          <p className="mt-2 text-sm text-swu-text">
            {clock
              ? clock.simulated
                ? `Simuliert: ${new Date(clock.now).toLocaleString('de-DE')}`
                : `Echte Zeit: ${new Date(clock.now).toLocaleString('de-DE')}`
              : 'Uhr wird geladen ...'}
          </p>
        </div>
        <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
          Test
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="rounded border border-swu-border bg-swu-bg px-3 py-2 text-sm text-swu-text"
        />
        <button
          onClick={() => void setDay(date || null)}
          disabled={!date}
          className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-2 text-sm font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
        >
          Datum setzen
        </button>
        <button
          onClick={() => void setDay(null)}
          className="rounded border border-swu-border px-4 py-2 text-sm font-semibold text-swu-muted transition hover:bg-white/5"
        >
          Echte Zeit
        </button>
        <button
          onClick={() => void runDaily()}
          className="rounded border border-swu-border px-4 py-2 text-sm font-semibold text-swu-text transition hover:bg-white/5"
        >
          Tick-Lauf
        </button>
      </div>
      {message && <p className="mt-3 text-sm text-swu-success">{message}</p>}
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    </div>
  );
}
