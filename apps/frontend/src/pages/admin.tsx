import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { getErrorMessage } from '../lib/errors';

type GameStatus = {
  status: 'ONLINE' | 'MAINTENANCE_ANNOUNCED' | 'MAINTENANCE';
  message: string;
};

const DEFAULT_STATUS_MESSAGES: Partial<Record<GameStatus['status'], string>> = {
  MAINTENANCE_ANNOUNCED: 'Eine Wartung des Spiels ist angekündigt.',
  MAINTENANCE: 'Das Spiel befindet sich derzeit in Wartung.',
};

const adminCards = [
  { title: 'RPG-Szenenschiffe', path: '/admin/rpg-ships', description: 'Eigene RPG-Transponder zuordnen und Szenenschiffe aus Spieleransichten ausblenden.', badge: 'Rollenspiel' },
  {
    title: 'Ticks',
    path: '/admin/ticks',
    description: 'Letzte Tick-Läufe prüfen und einzelne Jobs manuell starten.',
    badge: 'Runtime',
  },
  {
    title: 'Massennachricht',
    path: '/admin/messages',
    description: 'Systemnachricht an alle Spieler oder eine Fraktion schicken, optional per E-Mail.',
    badge: 'Spieler',
  },
  {
    title: 'Ship Spawn',
    path: '/admin/ships',
    description:
      'Schiffe für Spieler erzeugen, um Navigation, Kampf und Flotten schneller zu testen.',
    badge: 'Tools',
  },
  {
    title: 'Map Admin',
    path: '/admin/starmap',
    description:
      'Galaxy- und Systemkarten bearbeiten, Layer pflegen und Regionen verwalten.',
    badge: 'Starmap',
  },
  {
    title: 'Wurmlochkontrolle',
    path: '/admin/wormholes',
    description:
      'Zugangsregeln je Wurmloch pflegen. Ohne Erlaubnis ist kein Durchflug möglich.',
    badge: 'Starmap',
  },
  {
    title: 'Benutzerrechte',
    path: '/admin/users',
    description:
      'Berechtigungen für Spieler verwalten (z.B. Map Editor Zugang).',
    badge: 'Users',
  },
  {
    title: 'Fraktionen',
    path: '/admin/factions',
    description: 'Wählbarkeit der Fraktionen für neue Spieler verwalten.',
    badge: 'Onboarding',
  },
  {
    title: 'Awards',
    path: '/admin/awards',
    description: 'NPC-, Rollenspiel- und Community-Awards an Spieler vergeben.',
    badge: 'Spieler',
  },
  {
    title: 'Hutten-Deals',
    path: '/admin/trade-deals',
    description: 'Sofortangebote des Hutten-Kartells und Sabacc-Gewinnbaupläne verwalten.',
    badge: 'Handel',
  },
];

function GameStatusControl() {
  const [value, setValue] = useState<GameStatus | null>(null);
  const [status, setStatus] = useState<GameStatus['status']>('ONLINE');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const next = await api.get<GameStatus>('/game-status/admin');
    setValue(next);
    setStatus(next.status);
    setMessage(
      next.message === DEFAULT_STATUS_MESSAGES[next.status] ? '' : next.message,
    );
  };

  useEffect(() => {
    void load().catch((err) =>
      setError(getErrorMessage(err, 'Spielstatus konnte nicht geladen werden.')),
    );
  }, []);

  const save = async () => {
    if (
      status === 'MAINTENANCE' &&
      !window.confirm('Wartung starten? Normale Spieler verlieren sofort den Spielzugang.')
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.patch<GameStatus, GameStatus>('/game-status', {
        status,
        message,
      });
      setValue(next);
      setMessage(
        next.message === DEFAULT_STATUS_MESSAGES[next.status] ? '' : next.message,
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Spielstatus konnte nicht gespeichert werden.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-swu-border bg-swu-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-lg font-semibold text-swu-text">Spielstatus</div>
          <p className="mt-1 text-sm text-swu-muted">
            Steuert die öffentliche Meldung und den Zugang zum Spiel.
          </p>
        </div>
        {value && (
          <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
            {value.status === 'ONLINE'
              ? 'Online'
              : value.status === 'MAINTENANCE_ANNOUNCED'
                ? 'Angekündigt'
                : 'Wartung'}
          </span>
        )}
      </div>
      <div className="mt-4 space-y-3">
        <label className="block text-sm text-swu-primary">
          Status
          <select
            className="mt-1 block w-full rounded border border-swu-border bg-swu-bg px-3 py-2 text-swu-text"
            value={status}
            onChange={(event) => setStatus(event.target.value as GameStatus['status'])}
          >
            <option value="ONLINE">Online</option>
            <option value="MAINTENANCE_ANNOUNCED">Wartung angekündigt</option>
            <option value="MAINTENANCE">Wartung läuft</option>
          </select>
        </label>
        <label className="block text-sm text-swu-primary">
          Meldung <span className="text-swu-muted">(optional)</span>
          <textarea
            className="mt-1 block w-full rounded border border-swu-border bg-swu-bg px-3 py-2 text-swu-text"
            value={message}
            maxLength={2000}
            rows={3}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-2 text-sm font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
        >
          {busy ? 'Speichert...' : 'Spielstatus speichern'}
        </button>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </div>
  );
}

function CompleteAllBuilds() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ completed: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trigger = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.post<{ completed: string }>(
        '/admin/colony/complete-all-builds',
        {},
      );
      setResult(res);
    } catch (error: unknown) {
      setError(getErrorMessage(error, 'Fehlgeschlagen'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border border-swu-border bg-swu-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-lg font-semibold text-swu-text">Alle Bauten abschließen</div>
          <p className="mt-1 text-sm text-swu-muted">
            Schliesst sofort alle laufenden Gebaeude-, Fabrication-, Schiffbau- und Crew-Queues ab.
          </p>
        </div>
        <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
          Engine
        </span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={trigger}
          disabled={loading}
          className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-2 text-sm font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
        >
          {loading ? 'Wird verarbeitet...' : 'Alle Bauten abschließen'}
        </button>
        {result && (
          <span className="text-sm text-swu-success">
            Abgeschlossen — {result.completed}
          </span>
        )}
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>
    </div>
  );
}

function TickTrigger() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    tickNumber: number;
    status: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trigger = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.post<{ tickNumber: number; status: string }>(
        '/admin/tick/trigger',
        {},
      );
      setResult(res);
    } catch (error: unknown) {
      setError(getErrorMessage(error, 'Tick fehlgeschlagen'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border border-swu-border bg-swu-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-lg font-semibold text-swu-text">Game Tick</div>
          <p className="mt-1 text-sm text-swu-muted">
            Haupttick manuell auslösen — verarbeitet Resourcen, Forschung,
            Bevoelkerung und Schiffe.
          </p>
        </div>
        <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
          Engine
        </span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={trigger}
          disabled={loading}
          className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-2 text-sm font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
        >
          {loading ? 'Wird verarbeitet...' : 'Tick auslösen'}
        </button>
        {result && (
          <span className="text-sm text-swu-success">
            Tick #{result.tickNumber} — {result.status}
          </span>
        )}
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>
    </div>
  );
}

type HuttenClock = { simulated: boolean; day: string | null; now: string; realNow: string; enabled: boolean };

/** Nur zum Testen (lokal): Datum für den Auftrag des Hutten setzen und den Tick-Lauf dafür starten. In Produktion blendet sich die Konsole aus. */
function HuttenDailyTestControl() {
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

function NewsControl() {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [links, setLinks] = useState('');
  const [isChangelog, setIsChangelog] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const submit = async () => {
    await api.post('/news', { title, text, links: links.split(/\r?\n/).map((line) => line.trim()).filter(Boolean), isChangelog });
    setTitle(''); setText(''); setLinks(''); setIsChangelog(false); setStatus('News veröffentlicht.');
  };
  return <div className="border border-swu-border bg-swu-surface/70 p-5">
    <h3 className="font-bold text-swu-primary">News erstellen</h3>
    <div className="mt-3 space-y-3">
      <label className="block text-sm">Titel<input aria-label="Titel" value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full border border-swu-border bg-swu-bg p-2" /></label>
      <label className="block text-sm">Text mit BBCode<textarea aria-label="Text mit BBCode" value={text} onChange={(e) => setText(e.target.value)} className="mt-1 min-h-32 w-full border border-swu-border bg-swu-bg p-2" /></label>
      <label className="block text-sm">Links (einer pro Zeile)<textarea aria-label="Links" value={links} onChange={(e) => setLinks(e.target.value)} className="mt-1 min-h-20 w-full border border-swu-border bg-swu-bg p-2" /></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={isChangelog} onChange={(e) => setIsChangelog(e.target.checked)} /> Changelog</label>
      <button type="button" disabled={!title.trim() || !text.trim()} onClick={() => void submit()} className="border border-swu-accent px-4 py-2 text-swu-accent disabled:opacity-50">Veröffentlichen</button>
      {status && <p className="text-sm text-swu-positive">{status}</p>}
    </div>
  </div>;
}

function SendOrder66() {
  const [message, setMessage] = useState('');
  const [faction, setFaction] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (
      !window.confirm(
        `Nachricht an ${faction === 'REBEL_ALLIANCE' ? 'alle REBELLEN' : faction === 'GALACTIC_EMPIRE' ? 'alle IMPERIALEN' : 'ALLE Spieler'} senden? Sie erscheint als Overlay, bis sie bestätigt wird.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await api.post('/order-broadcasts', { message, ...(faction ? { faction } : {}) });
      setMessage('');
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Nachricht konnte nicht gesendet werden.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-swu-border bg-swu-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-lg font-semibold text-swu-text">Order 66 senden</div>
          <p className="mt-1 text-sm text-swu-muted">
            Zeigt allen Spielern beim Login ein Overlay mit dieser Nachricht, bis sie bestätigt wird.
          </p>
        </div>
        <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
          Broadcast
        </span>
      </div>
      <div className="mt-4 space-y-3">
        <textarea
          className="block w-full rounded border border-swu-border bg-swu-bg px-3 py-2 text-swu-text"
          value={message}
          maxLength={2000}
          rows={3}
          placeholder="Nachricht an alle Spieler"
          onChange={(event) => setMessage(event.target.value)}
        />
        <select
          aria-label="Empfänger"
          className="block w-full rounded border border-swu-border bg-swu-bg px-3 py-2 text-swu-text"
          value={faction}
          onChange={(event) => setFaction(event.target.value)}
        >
          <option value="">Alle Spieler</option>
          <option value="REBEL_ALLIANCE">Nur Rebellen</option>
          <option value="GALACTIC_EMPIRE">Nur Imperium</option>
        </select>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={busy || !message.trim()}
            onClick={() => void send()}
            className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-2 text-sm font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
          >
            {busy ? 'Sendet...' : 'Senden'}
          </button>
          {done && <span className="text-sm text-swu-success">Gesendet</span>}
          {error && <span className="text-sm text-red-400">{error}</span>}
        </div>
      </div>
    </div>
  );
}

export function AdminPage() {
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-swu-accent" style={{ fontFamily: 'var(--font-swu-display)' }}>Admin</h1>
        <p className="mt-1 text-sm text-swu-muted">
          Interne Werkzeuge für Tests, Content-Pflege und Kartenbearbeitung.
        </p>
      </div>

      <section>
        <h2 className="text-sm font-bold text-swu-muted uppercase tracking-wider mb-3">
          Quick Actions
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <TickTrigger />
          <HuttenDailyTestControl />
          <CompleteAllBuilds />
          <GameStatusControl />
          <NewsControl />
          <SendOrder66 />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-bold text-swu-muted uppercase tracking-wider mb-3">
          Tools
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {adminCards.map((card) => (
            <Link
              key={card.path}
              to={card.path}
              className="rounded-lg border border-swu-border bg-swu-surface p-5 transition hover:border-swu-accent hover:bg-swu-accent/5"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-lg font-semibold text-swu-text">
                    {card.title}
                  </div>
                  <p className="mt-2 text-sm text-swu-muted">
                    {card.description}
                  </p>
                </div>
                <span className="rounded border border-swu-accent/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-swu-accent">
                  {card.badge}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
