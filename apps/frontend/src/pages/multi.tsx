import { NumberInput } from '../components/NumberInput';
import { useContext, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MultiContext,
  open,
  type Pair,
  type Rules,
} from '../components/admin/MultiReport';
import { PmLink } from '../components/PmLink';
import { api } from '../services/api';
import { formatDateTime } from '../lib/format';
import { useLiveEffect } from '../hooks/use-live-effect';

type Entry = {
  id: string;
  at: string;
  a: number;
  b: number;
  actor: number;
  action: string;
  note: string;
};
type Detail = {
  log: Entry[];
  profiles: {
    id: number;
    username: string;
    faction: string | null;
    alliance: string | null;
    createdAt: string;
    lastActiveAt: string | null;
  }[];
  events: {
    round: number | null;
    at: string;
    player: number;
    kind: string;
    device: string;
    missing: boolean;
  }[];
  flows: {
    at: string;
    sender: number;
    recipient: number;
    amount: number;
    commodity: number;
    kind: string;
  }[];
  trades: {
    createdAt: string;
    buyerId: number;
    sellerId: number;
    wantedAmount: number;
    offeredAmount: number;
    wantedCommodityId: number;
    offeredCommodityId: number;
  }[];
};
const panel = 'border border-swu-border bg-black/20 rounded p-4 space-y-3';
const field = 'bg-swu-bg border border-swu-border rounded px-3 py-2';
const button = field + ' text-swu-accent hover:border-swu-accent';
function useData<T>(url: string) {
  const [data, set] = useState<T>();
  const [error, fail] = useState(false);
  useLiveEffect((background) => {
    let alive = true;
    if (!background) {
      set(undefined);
      fail(false);
    }
    api
      .get<T>(url)
      .then((r) => {
        if (alive) set(r);
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
    };
  }, [url]);
  return { data, error };
}
function History({ items }: { items: Entry[] }) {
  return (
    <div className="space-y-2 break-words">
      {!items.length && 'Keine Einträge.'}
      {items.map((l) => (
        <p key={l.id}>
          {formatDateTime(l.at)} · {l.actor ? '#' + l.actor : '—'} ·{' '}
          {l.a && '#' + l.a + ' ↔ #' + l.b} <b>{l.action}</b> {l.note}
        </p>
      ))}
    </div>
  );
}
function Audit() {
  const { data, error } = useData<Entry[]>('/multi/admin/log');
  return (
    <div className={panel}>
      {data ? (
        <History items={data} />
      ) : error ? (
        'Protokoll nicht verfügbar'
      ) : (
        'Lädt…'
      )}
    </div>
  );
}
function useMultiReport() {
  const context = useContext(MultiContext);
  if (!context) throw new Error('MultiContext fehlt');
  return context;
}
function Settings({ rules }: { rules: Rules }) {
  const { reload } = useMultiReport();
  const [value, set] = useState(rules);
  const [msg, show] = useState('');
  const labels = {
    days: 'Zeitraum in Tagen (1–30)',
    seconds: 'Wechsel in Sekunden (1–3600)',
    switches: 'Mindestzahl Wechsel (1–100)',
    alert: 'Warnschwelle (ab 16)',
    critical: 'Kritisch ab (66–100)',
  };
  return (
    <form
      className={panel}
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api.post('/multi/admin/settings', value);
          await reload();
          show('Gespeichert.');
        } catch {
          show(
            'Speichern fehlgeschlagen. Prüfe Werte und Reihenfolge der Schwellen.',
          );
        }
      }}
    >
      <label>
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => set({ ...value, enabled: e.target.checked })}
        />{' '}
        Neue Ereignisse erfassen
      </label>
      <p>
        Bestehende Daten bleiben bis zum Ablauf der Aufbewahrungsfrist
        auswertbar. IP-Abgleich erfordert eine separate Serverfreigabe.
      </p>
      <div className="flex flex-wrap gap-4">
        <label>
          <input
            type="checkbox"
            checked={value.devices}
            onChange={(e) => set({ ...value, devices: e.target.checked })}
          />{' '}
          Browser und Kontowechsel
        </label>
        <label>
          <input
            type="checkbox"
            checked={value.economy}
            onChange={(e) => set({ ...value, economy: e.target.checked })}
          />{' '}
          Direkte Lieferungen
        </label>
      </div>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
        <label key={k} className="flex items-center justify-between max-w-md">
          {labels[k]}
          <NumberInput
            className={field + ' w-28'}
            min={1}
            required
            value={value[k]}
            onChange={(e) => set({ ...value, [k]: Number(e.target.value) })}
          />
        </label>
      ))}
      <button className={button}>Regeln speichern</button>{' '}
      <span role="status">{msg}</span>
    </form>
  );
}
function Review({ pair: p }: { pair: Pair }) {
  const { reload, report } = useMultiReport();
  const [rev, bump] = useState(0);
  const { data: d, error } = useData<Detail>(
    '/multi/admin/' + p.a + '/' + p.b + '?v=' + rev,
  );
  const [msg, show] = useState('');
  const [busy, wait] = useState(false);
  const related = (report?.cases ?? []).filter(
    (x) => x !== p && [p.a, p.b].some((id) => id === x.a || id === x.b),
  );
  return (
    <section className={panel}>
      <h2 className="font-bold text-swu-primary">
        {p.first} ↔ {p.second} · {p.score}/100 · {p.status}
      </h2>
      {[p.a, p.b].map((id, i) => (
        <div key={id} className="flex gap-4">
          <Link className="text-swu-accent" to={'/admin/users?player=' + id}>
            #{id} verwalten / sperren
          </Link>
          <PmLink playerId={id} playerName={i ? p.second : p.first}>
            Nachricht
          </PmLink>
        </div>
      ))}
      <p>
        Haushalt · {p.household} | Gemeinsame IP an {p.days} Tagen | {p.devices}{' '}
        gemeinsame Browser | {p.changes} schnelle Wechsel | {p.deliveries}{' '}
        einseitige Liefertage
      </p>
      {Object.entries(p.reasons).map(([label, n]) => (
        <div key={label}>
          <b className="text-swu-accent">+{n}</b> {label}
        </div>
      ))}
      {related.length > 0 && (
        <div>
          Weitere Verbindungen{' '}
          {related.map((x) => (
            <Link
              className="inline-block px-2 text-swu-accent"
              key={x.a + '-' + x.b}
              to={'?pair=' + x.a + '-' + x.b}
            >
              {x.first} ↔ {x.second} ({x.score})
            </Link>
          ))}
        </div>
      )}
      {d ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {d.profiles.map((u) => (
              <div key={u.id} className={panel}>
                <b>{u.username}</b> · {u.faction ?? 'Ohne Fraktion'}
                <p>Allianz · {u.alliance ?? 'Keine'}</p>
                <p>Registriert · {formatDateTime(u.createdAt)}</p>
                <p>
                  Aktiv ·{' '}
                  {u.lastActiveAt ? formatDateTime(u.lastActiveAt) : '—'}
                </p>
              </div>
            ))}
          </div>
          <details open>
            <summary>Prüfverlauf und Anträge</summary>
            <History items={d.log} />
          </details>
          <details>
            <summary>Anmeldungen beider Konten ({d.events.length})</summary>
            {d.events.map((v, i) => (
              <p key={i}>
                {formatDateTime(v.at)} · Runde {v.round ?? '—'} · #{v.player} ·{' '}
                {v.kind} · {v.missing ? '—' : 'Browser ' + v.device}
              </p>
            ))}
          </details>
          <details>
            <summary>Direkte Lieferungen ({d.flows.length})</summary>
            {d.flows.map((v, i) => (
              <p key={i}>
                {formatDateTime(v.at)} · #{v.sender} → #{v.recipient} · {v.kind}{' '}
                {v.amount} × Ware #{v.commodity}
              </p>
            ))}
          </details>
          <details>
            <summary>Handelsgeschäfte ({d.trades.length})</summary>
            {d.trades.map((v, i) => (
              <p key={i}>
                {formatDateTime(v.createdAt)} · Verkäufer #{v.sellerId} → Käufer
                #{v.buyerId} · {v.offeredAmount} × #{v.offeredCommodityId} gegen{' '}
                {v.wantedAmount} × #{v.wantedCommodityId}
              </p>
            ))}
          </details>
          <small>
            Jeweils die letzten 100 Einträge. Handelsgeschäfte dienen als
            Kontext und fließen nicht in die Punkte ein.
          </small>
        </>
      ) : error ? (
        'Details nicht verfügbar'
      ) : (
        'Lädt…'
      )}
      <form
        className="grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          wait(true);
          try {
            await api.post('/multi/admin/review', {
              a: p.a,
              b: p.b,
              action: f.get('action'),
              note: f.get('note'),
            });
            form.reset();
            bump((x) => x + 1);
            await reload();
            show('Entscheidung protokolliert.');
          } catch {
            show('Speichern fehlgeschlagen.');
          } finally {
            wait(false);
          }
        }}
      >
        <select className={field} name="action" aria-label="Prüfentscheidung">
          {[
            'Notiz',
            'Beobachten',
            'Unbedenklich',
            'Abgeschlossen',
            'Offen',
            'Bestätigt',
            'Abgelehnt',
            'Kein',
          ].map((a) => (
            <option key={a} value={a}>
              {a === 'Kein'
                ? 'Haushaltsfreigabe zurücksetzen'
                : ['Bestätigt', 'Abgelehnt'].includes(a)
                  ? 'Haushalt · ' + a
                  : a}
            </option>
          ))}
        </select>
        <textarea
          className={field}
          required
          maxLength={1000}
          name="note"
          aria-label="Interne Begründung"
          placeholder="Interne Begründung"
        />
        <button className={button} disabled={busy || !d}>
          Entscheidung dokumentieren
        </button>
        <span role="status">{msg}</span>
      </form>
    </section>
  );
}
export function MultiPage() {
  const state = useContext(MultiContext);
  const [params, set] = useSearchParams();
  const [query, search] = useState('');
  const [view, change] = useState('Alle');
  const report = state?.report;
  if (!report)
    return (
      <p className="p-4">
        {state?.failed
          ? 'Auswertung nicht verfügbar. Migration prüfen.'
          : 'Auswertung lädt…'}
      </p>
    );
  const { rules, cases } = report;
  const level = (p: Pair) =>
    p.score >= rules.critical
      ? 'Kritisch'
      : p.score >= rules.alert
        ? 'Auffällig'
        : 'Hinweise';
  const player = Number(params.get('player'));
  const key = (p: Pair) => p.a + '-' + p.b;
  const selected = cases.find((x) => key(x) === params.get('pair'));
  const filtered = cases.filter(
    (p) =>
      (!player || p.a === player || p.b === player) &&
      [p.first, p.second, p.a, p.b].some((v) =>
        String(v).toLowerCase().includes(query.trim().toLowerCase()),
      ) &&
      (view === 'Alle' ||
        (view === level(p) && open(p)) ||
        (view === 'Haushalte' && p.household !== 'Kein') ||
        (view === 'Geprüft' && !open(p))),
  );
  return (
    <main className="p-4 space-y-4 text-sm">
      <header className="flex flex-wrap gap-3 items-center">
        <h1 className="text-lg text-swu-primary font-bold">Multi-Accounts</h1>
        <button className={button} onClick={state.reload}>
          Neu bewerten
        </button>
        {!rules.enabled && (
          <span className="text-amber-400">Erfassung deaktiviert</span>
        )}
        {state.failed && 'Daten veraltet'}
      </header>
      <p>
        IP-Abgleich {report.ipEnabled ? 'freigegeben' : 'aus'} · Letzte{' '}
        {rules.days} Tage · Hinweise sind kein Beweis. Keine automatischen
        Sperren.
      </p>
      <nav className="flex flex-wrap gap-2">
        {[
          'Alle',
          'Kritisch',
          'Auffällig',
          'Hinweise',
          'Netzwerke',
          'Haushalte',
          'Geprüft',
          'Protokoll',
          'Regeln',
        ].map((v) => (
          <button
            key={v}
            className={
              button + (view === v ? ' border-swu-accent font-bold' : '')
            }
            onClick={() => {
              change(v);
              set({});
              search('');
            }}
          >
            {v}{' '}
            {['Kritisch', 'Auffällig', 'Hinweise'].includes(v) &&
              cases.filter((p) => level(p) === v && open(p)).length}
          </button>
        ))}
      </nav>
      {view === 'Regeln' ? (
        <Settings rules={rules} />
      ) : view === 'Protokoll' ? (
        <Audit />
      ) : view === 'Netzwerke' ? (
        <Networks
          cases={cases}
          select={(p) => {
            change('Alle');
            set({ pair: key(p) });
          }}
        />
      ) : (
        <>
          {selected && <Review key={key(selected)} pair={selected} />}
          {player > 0 && (
            <p>
              Spieler #{player}{' '}
              <button className={button} onClick={() => set({})}>
                Filter entfernen
              </button>
            </p>
          )}
          <input
            className={field}
            placeholder="Spieler oder ID"
            aria-label="Spieler oder ID"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="overflow-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  {['Risiko', 'Konten', 'Status', 'Haushalt', ''].map((h) => (
                    <th className="p-2" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={key(p)} className="border-t border-swu-border">
                    <td
                      className={
                        'p-2 ' +
                        (p.score >= rules.critical
                          ? 'text-red-400'
                          : p.score >= rules.alert
                            ? 'text-amber-400'
                            : 'text-swu-muted')
                      }
                    >
                      {p.score} / 100
                    </td>
                    <td>
                      {p.first} #{p.a} ↔ {p.second} #{p.b}
                    </td>
                    <td>{p.status}</td>
                    <td>{p.household}</td>
                    <td>
                      <button
                        className={button}
                        onClick={() => {
                          set({ pair: key(p) });
                          window.scrollTo(0, 0);
                        }}
                      >
                        Prüfen
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && <p>Keine passenden Kontopaare.</p>}
        </>
      )}
    </main>
  );
}

function Networks({
  cases,
  select,
}: {
  cases: Pair[];
  select: (p: Pair) => void;
}) {
  const connections = new Map<number, { name: string; links: Pair[] }>();
  for (const p of cases) {
    if (!p.score) continue;
    for (const id of [p.a, p.b]) {
      const node = connections.get(id) ?? {
        name: id === p.a ? p.first : p.second,
        links: [],
      };
      node.links.push(p);
      connections.set(id, node);
    }
  }
  const hubs = [...connections.entries()]
    .filter(([, n]) => n.links.length > 1)
    .sort((a, b) => b[1].links.length - a[1].links.length);
  return (
    <section className="space-y-4">
      <p>
        Konten mit mehreren Verbindungen. Pfeile zeigen die Richtung einseitiger
        Lieferungen an mindestens drei Tagen. Linien zeigen sonstige Hinweise.
      </p>
      {!hubs.length && <p>Noch keine gemeinsamen Knoten.</p>}
      {hubs.map(([id, n]) => (
        <details key={id} className={panel}>
          <summary className="cursor-pointer text-swu-primary">
            {n.name} #{id} · {n.links.length} Verbindungen ·{' '}
            {
              n.links.filter((x) => x.recipient === id && x.deliveries >= 3)
                .length
            }{' '}
            regelmäßige Zulieferer
          </summary>
          <div className="flex items-center gap-2">
            <strong className={field}>{n.name}</strong>
            <div className="grid grow">
              {n.links.map((p) => (
                <button
                  key={p.a + '-' + p.b}
                  onClick={() => select(p)}
                  className="flex items-center text-left py-1 text-swu-accent"
                >
                  <span className="min-w-10 border-t border-swu-border grow" />
                  <span className="px-2 text-xl">
                    {p.deliveries < 3 ? '—' : p.recipient === id ? '←' : '→'}
                  </span>
                  <span className={field + ' w-2/3'}>
                    {p.a === id ? p.second : p.first} · {p.score}/100
                  </span>
                </button>
              ))}
            </div>
          </div>
        </details>
      ))}
    </section>
  );
}
