import { FrontTourButton, useFrontTour } from '../components/tutorial/FrontTour';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  stripShipNameBbCode,
  type FrontMissionTarget,
  type FrontMissionKind,
} from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import { api } from '../services/api';

const button =
  'rounded border border-swu-border px-3 py-2 text-sm text-swu-primary hover:bg-swu-primary/10 disabled:opacity-50';
const action =
  'rounded bg-swu-primary px-3 py-2 text-sm font-bold text-swu-bg disabled:opacity-40';
const signed = (n: number) => (n > 0 ? '+' + n : String(n));

function Mission({
  target: t,
  kind,
  busy,
  submit,
}: {
  target: FrontMissionTarget;
  kind: FrontMissionKind;
  busy: boolean;
  submit: (path: string) => void;
}) {
  const scan = kind === 'SCAN';
  const points = scan ? 2 : 3;
  const delta = t.faction === 1 ? points : -points;
  const order = t.orders.find((o) => o.kind === kind);
  const [selected, setSelected] = useState<number>();
  if (!scan && !t.supplyName) return <p>Versorgung derzeit nicht verfügbar.</p>;
  const ready = (s: FrontMissionTarget['ships'][number]) =>
    scan ? s.sensors : s.supplyStock >= t.supplyAmount;
  const ship =
    t.ships.find((s) => s.id === selected) ?? t.ships.find(ready) ?? t.ships[0];
  const reason =
    t.used + points > 5
      ? 'Dein Tagesbudget reicht nicht aus.'
      : t.factionUsed + points > 15
        ? 'Tageslimit der Fraktion am Ziel erreicht.'
        : Math.abs(t.score + delta) > 100
          ? 'Kontrollgrenze erreicht.'
          : null;
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-swu-border bg-swu-surface p-4"
      data-tutorial={scan ? 'mission-scan' : 'mission-supply'}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">{scan ? 'Aufklärung' : 'Versorgung'}</h3>
        <span className="text-sm text-swu-primary">{signed(delta)} Punkte</span>
      </div>
      <p className="text-sm text-swu-muted">
        {scan
          ? 'Scanne das Ziel mit aktiven, intakten Langstreckensensoren.'
          : `Liefere ${t.supplyAmount} Einheiten ${t.supplyName} aus dem Frachtraum deines Schiffs.`}
      </p>
      {order?.after != null && order.before != null ? (
        <div
          className="mt-auto rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-swu-positive"
          data-tutorial="mission-receipt"
        >
          <strong>
            Abgeschlossen · {signed(order.after - order.before)} Punkte
          </strong>
          <p>
            Kontrolle {signed(order.before)} → {signed(order.after)}
          </p>
          {!scan && (
            <p>
              {t.supplyAmount} {t.supplyName} geliefert
            </p>
          )}
        </div>
      ) : (
        <>
          {reason && <p className="text-sm text-swu-warning">{reason}</p>}
          {!order ? (
            <button
              className={action + ' mt-auto'}
              disabled={busy || !!reason}
              onClick={() => submit('accept/' + t.systemId + '/' + kind)}
            >
              {scan ? 'Aufklärung' : 'Versorgung'} annehmen
            </button>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-wider text-swu-warning">
                Angenommen
              </p>
              {ship ? (
                <>
                  <label className="text-sm">
                    Schiff vor Ort
                    <select
                      className="mt-1 block w-full min-w-0 rounded border border-swu-border bg-swu-bg p-2"
                      value={ship.id}
                      onChange={(e) => setSelected(Number(e.target.value))}
                    >
                      {t.ships.map((s) => (
                        <option key={s.id} value={s.id}>
                          {stripShipNameBbCode(s.name)} ·{' '}
                          {scan
                            ? s.sensors
                              ? 'Sensoren bereit'
                              : 'Sensoren inaktiv'
                            : s.supplyStock + ' ' + t.supplyName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Link
                    className="text-sm text-swu-primary underline"
                    to={'/spacecraft/' + ship.id}
                  >
                    Schiff öffnen
                  </Link>
                  <button
                    className={action}
                    disabled={busy || !!reason || !ready(ship)}
                    onClick={() => submit(order.id + '/complete/' + ship.id)}
                  >
                    {scan
                      ? 'Jetzt scannen'
                      : t.supplyAmount + ' ' + t.supplyName + ' abgeben'}
                  </button>
                </>
              ) : (
                <p className="text-sm">
                  Kein einsatzbereites Schiff am Ziel.{' '}
                  <Link className="text-swu-primary underline" to="/spacecraft">
                    Zur Schiffsansicht
                  </Link>
                </p>
              )}
              <button
                disabled={busy}
                className={button + ' mt-auto'}
                onClick={() => submit(order.id + '/cancel')}
              >
                Einsatz abbrechen
              </button>
            </>
          )}
        </>
      )}
    </article>
  );
}

export function FrontMissionsPage() {
  const tour = useFrontTour();
  const [params, setParams] = useSearchParams();
  const [targets, setTargets] = useState<FrontMissionTarget[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const load = useCallback(async (path?: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (path) {
        try {
          await api.post('/front-missions/' + path, {});
          setMessage(
            path.startsWith('accept/')
              ? 'Einsatz angenommen.'
              : path.endsWith('/cancel')
                ? 'Einsatz abgebrochen.'
                : 'Einsatz abgeschlossen. Dein Beitrag wurde gewertet.',
          );
        } catch (e) {
          setMessage(
            e instanceof Error
              ? e.message
              : 'Einsatz konnte nicht verarbeitet werden.',
          );
        }
      }
      setTargets(await api.get<FrontMissionTarget[]>('/front-missions'));
    } catch {
      setTargets(undefined);
      setMessage('Einsätze konnten nicht geladen werden. Bitte aktualisieren.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const selected = params.get('system');
  const target = selected
    ? targets?.find((t) => String(t.systemId) === selected)
    : (targets?.find((t) => t.orders.some((o) => o.after === null)) ??
      targets?.[0]);
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 text-swu-text">
      <PageHeader segments={[{ label: 'Einsätze' }]} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-swu-primary">
          Galaktischer Bürgerkrieg
        </h1>
        <button className={button} disabled={busy} onClick={() => void load()}>
          Aktualisieren
        </button>
      </div>
      {targets && <FrontTourButton target={target} />}
      <p className="text-sm text-swu-muted">
        Einsätze verfallen täglich um 03:00 Uhr (Berlin). Pro Ziel kannst du
        jede Art einmal abschließen. Erst der Abschluss zählt.
      </p>
      {message && (
        <p
          role="status"
          className="rounded border border-swu-border p-3 text-sm"
        >
          {message}
        </p>
      )}
      {!targets && busy && <p>Lade Einsätze …</p>}
      {targets?.length === 0 && (
        <p>
          Keine bekannten Frontziele. Erkunde Systeme auf der{' '}
          <Link className="underline" to="/starmap">
            Sternenkarte
          </Link>
          .
        </p>
      )}
      {!!targets?.length && (
        <>
          <div className="flex flex-wrap gap-2" data-tutorial="mission-targets">
            {targets.map((t) => (
              <button
                key={t.systemId}
                disabled={busy || !!tour?.active}
                aria-pressed={t === target}
                className={
                  button +
                  ' aria-pressed:border-swu-primary aria-pressed:bg-swu-primary/10'
                }
                onClick={() => {
                  setParams({ system: String(t.systemId) });
                  setMessage('');
                }}
              >
                {t.name}
                {t.orders.some((o) => o.after === null) ? ' · aktiv' : ''}
              </button>
            ))}
          </div>
          {target ? (
            <>
              <section className="rounded-lg border border-swu-border bg-swu-surface p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h2 className="font-bold">
                    {target.name} · {target.cx} | {target.cy}
                  </h2>
                  <Link
                    className="text-sm text-swu-primary underline"
                    to={`/starmap?layer=${target.layerId}&x=${target.cx}&y=${target.cy}&front=1`}
                  >
                    Auf der Karte anzeigen
                  </Link>
                </div>
                <p className="my-2 text-sm">
                  Kontrolle {signed(target.score)} · Deine Seite:{' '}
                  {target.faction === 1 ? 'Rebellenallianz' : 'Imperium'}
                </p>
                <div className="flex flex-wrap gap-x-6 text-sm text-swu-muted">
                  <span>Dein Tagesbudget: {target.used} / 5 verbraucht</span>
                  <span>
                    Fraktion am Ziel: {target.factionUsed} / 15 verbraucht
                  </span>
                </div>
              </section>
              <p className="text-sm">
                Fliege zum Galaxiefeld oder ins System. Das Schiff muss frei,
                abgedockt und ausreichend bemannt sein. Prüfe vor dem Start auch
                die Rückflugreserve.
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {(['SCAN', 'SUPPLY'] as const).map((kind) => (
                  <Mission
                    key={target.systemId + kind}
                    target={target}
                    kind={kind}
                    busy={busy || !!tour?.active}
                    submit={(path) => {
                      if (!selected)
                        setParams(
                          { system: String(target.systemId) },
                          { replace: true },
                        );
                      void load(path);
                    }}
                  />
                ))}
              </div>
            </>
          ) : (
            <p>Dieses Ziel ist nicht verfügbar.</p>
          )}
        </>
      )}
    </div>
  );
}
