import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminNav } from '../components/admin/AdminLayout';
import { api } from '../services/api';
import { getErrorMessage } from '../lib/errors';
import { PageHeader } from '../components/PageHeader';
import type { AdminWeatherLayerDto } from '@swuniverse/shared';

type GameStatus = {
  status: 'ONLINE' | 'MAINTENANCE_ANNOUNCED' | 'MAINTENANCE';
  message: string;
};

const DEFAULT_STATUS_MESSAGES: Partial<Record<GameStatus['status'], string>> = {
  MAINTENANCE_ANNOUNCED: 'Eine Wartung des Spiels ist angekündigt.',
  MAINTENANCE: 'Das Spiel befindet sich derzeit in Wartung.',
};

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

/** STU admin overview "Wetterbericht": one small ion storm map per layer. */
function WeatherReport() {
  const [layers, setLayers] = useState<AdminWeatherLayerDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<AdminWeatherLayerDto[]>('/starmap/admin/weather')
      .then(setLayers)
      .catch((err: unknown) => setError(getErrorMessage(err, 'Wetterbericht konnte nicht geladen werden')));
  }, []);
  return (
    <section aria-label="Wetterbericht">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-swu-muted">Wetterbericht</h2>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {layers === null && !error && <p className="text-sm text-swu-muted">Lade Wetterbericht…</p>}
      <div className="flex flex-wrap gap-3">
        {layers?.map((layer) => (
          <Link
            key={layer.layerId}
            to="/admin/live-map"
            className="w-48 border border-swu-border bg-swu-surface p-2 transition hover:border-swu-accent"
          >
            <div className="text-sm font-semibold text-swu-text">{layer.name}</div>
            <svg
              role="img"
              aria-label={`Ionenstürme auf ${layer.name}: ${layer.stormFields.length} Felder`}
              viewBox={`0 0 ${layer.width} ${layer.height}`}
              preserveAspectRatio="xMidYMid meet"
              className="mt-1 aspect-square w-full bg-[#050608]"
            >
              {layer.stormFields.map((field) => (
                <rect key={`${field.cx},${field.cy}`} x={field.cx - 1} y={field.cy - 1} width={1} height={1} fill="#5bcaff" />
              ))}
            </svg>
            <div className="mt-1 text-xs text-swu-muted">
              {layer.stormFields.length > 0 ? `${layer.stormFields.length} Sturmfelder` : 'Keine Ionenstürme'}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function AdminPage() {
  const groups = useAdminNav();
  return (
    <main className="space-y-6 p-4 sm:p-6">
      <PageHeader segments={[{ label: 'Admin' }]}>
        <p className="text-sm text-swu-muted">Interne Werkzeuge für Tests, Content-Pflege und Kartenbearbeitung.</p>
      </PageHeader>

      <div className="max-w-xl">
        <GameStatusControl />
      </div>

      <WeatherReport />

      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-swu-muted">{group.title}</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {group.items.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className="border border-swu-border bg-swu-surface p-4 transition hover:border-swu-accent hover:bg-swu-accent/5"
              >
                <div className="font-semibold text-swu-text">{item.label}</div>
                <p className="mt-1 text-sm text-swu-muted">{item.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
