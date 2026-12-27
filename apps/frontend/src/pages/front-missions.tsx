import { useCallback, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  WsEventType,
  type FrontMissionKind,
  type FrontMissionResult,
  type FrontMissionTarget,
} from '@swuniverse/shared';
import { PageHeader } from '../components/PageHeader';
import {
  ControlBar,
  signed,
  styles,
} from '../components/starmap/CivilWarOverlay';
import { FrontTourButton, useFrontTour } from '../components/tutorial/FrontTour';
import { useSocket } from '../hooks/use-socket';
import { MISSION_TEXT, missionGoal, missionTask } from '../lib/front-missions';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';
import { localeTag, t } from '../lib/i18n';

const PERSONAL_LIMIT = 5;
const FACTION_LIMIT = 15;
const panel = 'border border-swu-border bg-swu-surface/70';
const panelHeader =
  'flex justify-between gap-3 border-b border-swu-border px-3 py-2 font-bold text-swu-primary';

function styleOf(score: number) {
  if (score <= -61) return styles.EMPIRE;
  if (score <= -21) return styles.EMPIRE_INFLUENCE;
  if (score <= 20) return styles.CONTESTED;
  return score <= 60 ? styles.REBEL_INFLUENCE : styles.REBEL;
}
const openOrders = (system: FrontMissionTarget) =>
  system.orders.filter((o) => o.after === null);
const pointsOf = (system: FrontMissionTarget, kind: FrontMissionKind) =>
  system.missions.find((m) => m.kind === kind)?.points ?? 0;

function Limit({
  label,
  used,
  max,
}: {
  label: string;
  used: number;
  max: number;
}) {
  return (
    <div className="px-3 py-2">
      {label}{' '}
      <strong className="whitespace-nowrap">
        {used} / {max}
      </strong>
      <div aria-hidden="true" className="mt-1 flex gap-0.5">
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 ${i < used ? 'bg-swu-accent' : 'bg-swu-border/40'}`}
          />
        ))}
      </div>
    </div>
  );
}

function Mission({
  target: system,
  kind,
  planned,
  busy,
  submit,
}: {
  target: FrontMissionTarget;
  kind: FrontMissionKind;
  /** Points of today including all accepted missions. */
  planned: number;
  busy: boolean;
  submit: (path: string) => void;
}) {
  const mission = system.missions.find((m) => m.kind === kind);
  if (!mission) return null;
  const { points, prestige } = mission;
  const order = system.orders.find((o) => o.kind === kind);
  const reason =
    kind === 'SUPPLY' && !system.supply
      ? t('Derzeit nicht verfügbar')
      : planned + points > PERSONAL_LIMIT
        ? t('Tageslimit reicht nicht')
        : system.factionUsed + points > FACTION_LIMIT
          ? t('Tageslimit der Fraktion erreicht')
          : Math.abs(system.score + (system.faction === 1 ? points : -points)) > 100
            ? t('Kontrollgrenze erreicht')
            : null;
  const running = order?.after === null && !order.lost;
  return (
    <article className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-2 md:grid-cols-[minmax(0,1fr)_7rem_16rem]">
      <div>
        <h3 className="font-bold">{MISSION_TEXT[kind].name}</h3>
        <p className="text-swu-muted">
          {running
            ? missionGoal(order, system.name)
            : missionTask(kind, order?.supply ?? system.supply)}
        </p>
        {running && (
          <p className="text-swu-warning">
            {t('Angenommen')}
            {kind === 'SUPPLY' &&
              ` ${t('· {{progress}} / {{amount}} geliefert', { progress: order.progress, amount: String(order.supply?.amount) })}`}
          </p>
        )}
        {order?.lost && (
          <p className="text-swu-warning">
            {t('Das Ziel ist verloren. Morgen gibt es einen neuen Auftrag.')}
          </p>
        )}
      </div>
      <div>
        <strong className="block text-swu-accent">{t('{{points}} Punkte', { points })}</strong>
        <span className="text-swu-muted">{t('+{{prestige}} Ansehen', { prestige })}</span>
      </div>
      <div className="col-span-full flex items-center gap-4 md:col-span-1 md:justify-end">
        {!order ? (
          reason ? (
            <span className="text-swu-warning">{reason}</span>
          ) : (
            <button
              type="button"
              className="bg-swu-accent px-4 py-2 font-bold text-swu-bg hover:brightness-110 disabled:opacity-40"
              aria-label={t('{{name}} annehmen', { name: MISSION_TEXT[kind].name })}
              disabled={busy}
              onClick={() => submit(`accept/${system.systemId}/${kind}`)}
            >
              {t('Annehmen')}
            </button>
          )
        ) : order.after !== null ? (
          <strong className="text-swu-positive">{t('✓ Erledigt')}</strong>
        ) : (
          !order.lost && (
            <>
              <button
                type="button"
                className="py-2 text-swu-muted hover:text-swu-accent disabled:opacity-40"
                aria-label={t('{{name}} abbrechen', { name: MISSION_TEXT[kind].name })}
                disabled={busy}
                onClick={() => submit(`${order.id}/cancel`)}
              >
                {t('Abbrechen')}
              </button>
              <Link
                className="whitespace-nowrap py-2 font-bold text-swu-primary hover:text-swu-accent"
                to="/spacecraft"
              >
                {t('Zur Schiffsübersicht →')}
              </Link>
            </>
          )
        )}
      </div>
    </article>
  );
}

function History({ entries }: { entries: FrontMissionResult[] }) {
  return (
    <section className={panel}>
      <header className={panelHeader}>
        <h2>{t('Abgeschlossene Einsätze')}</h2>
      </header>
      {entries.length === 0 ? (
        <p className="px-3 py-2 text-swu-muted">
          {t('Noch kein Einsatz abgeschlossen.')}
        </p>
      ) : (
        <ul className="max-h-80 divide-y divide-swu-border/60 overflow-y-auto">
          {entries.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap justify-between gap-x-4 px-3 py-2"
            >
              <span>
                <span className="text-swu-positive">✓</span>{' '}
                <strong>{MISSION_TEXT[e.kind].name}</strong> · {e.systemName}
                {e.targetName && ` · ${e.targetName}`}
              </span>
              <span className="text-swu-muted">
                {signed(e.before)} → {signed(e.after)}
                {e.prestige > 0 && ` ${t('· +{{prestige}} Ansehen', { prestige: e.prestige })}`}
                {' · '}
                <time dateTime={e.at}>
                  {new Date(e.at).toLocaleString(localeTag(), {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FrontMissionsPage() {
  const tour = useFrontTour();
  const [params, setParams] = useSearchParams();
  const [targets, setTargets] = useState<FrontMissionTarget[]>();
  const [history, setHistory] = useState<FrontMissionResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef(false);

  const load = useCallback(async () => {
    try {
      const [board, log] = await Promise.all([
        api.get<FrontMissionTarget[]>('/front-missions'),
        api.get<FrontMissionResult[]>('/front-missions/history'),
      ]);
      setTargets(board);
      setHistory(log);
    } catch {
      setTargets(undefined);
      setMessage(t('Einsätze konnten nicht geladen werden. Bitte lade die Seite neu.'));
    }
  }, []);
  const submit = async (path: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      await api.post('/front-missions/' + path, {});
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : t('Einsatz konnte nicht verarbeitet werden.'),
      );
    }
    await load();
    pending.current = false;
    setBusy(false);
  };
  useLiveEffect(() => {
    void load();
  }, [load]);
  // A mission completed in another tab shows up here by itself.
  useSocket(WsEventType.FRONT_MISSION_UPDATED, () => void load());

  const selected = params.get('system');
  const target = selected
    ? targets?.find((system) => String(system.systemId) === selected)
    : (targets?.find((system) => openOrders(system).length > 0) ?? targets?.[0]);
  const planned = (targets ?? []).reduce(
    (sum, system) =>
      openOrders(system)
        .filter((o) => !o.lost)
        .reduce((n, o) => n + pointsOf(system, o.kind), sum),
    targets?.[0]?.used ?? 0,
  );
  const locked = busy || !!tour?.active;

  return (
    <div className="mx-auto max-w-5xl space-y-3 p-3 text-xs text-swu-text">
      <PageHeader segments={[{ label: t('Einsätze') }]} />
      {message && (
        <p role="status" className={panel + ' px-3 py-2 text-swu-warning'}>
          {message}
        </p>
      )}
      {!targets && !message && <p>{t('Lade Einsätze …')}</p>}
      {targets?.length === 0 && (
        <p>
          {t('Keine bekannten Frontziele. Erkunde Systeme auf der')}{' '}
          <Link
            className="text-swu-primary hover:text-swu-accent"
            to="/starmap"
          >
            {t('Sternenkarte')}
          </Link>
          .
        </p>
      )}
      {!!targets?.length && (
        <div className="grid items-start gap-3 md:grid-cols-[16rem_minmax(0,1fr)]">
          <section className={panel}>
            <header className={panelHeader}>
              <h2>{t('Frontsysteme')}</h2>
            </header>
            <div className="divide-y divide-swu-border/60">
              {targets.map((system) => {
                const [symbol, label, color] = styleOf(system.score);
                const accepted = openOrders(system).length;
                return (
                  <button
                    key={system.systemId}
                    type="button"
                    disabled={locked}
                    aria-pressed={system === target}
                    className="block w-full px-3 py-2 text-left hover:bg-white/5 aria-pressed:bg-swu-accent/10 aria-pressed:shadow-[inset_3px_0_0_var(--color-swu-accent)]"
                    onClick={() => {
                      setParams({ system: String(system.systemId) });
                      setMessage('');
                    }}
                  >
                    <span className="flex justify-between gap-2">
                      <strong>{system.name}</strong>
                      <span className={color} title={label}>
                        {symbol} {signed(system.score)}
                      </span>
                    </span>
                    <span className="flex justify-between gap-2 text-swu-muted">
                      {system.cx} | {system.cy}
                      {accepted > 0 && (
                        <span className="text-swu-warning">
                          {t('{{accepted}} angenommen', { accepted })}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          <div className="space-y-3">
            {target ? (
              <>
                <section className={panel}>
                  <header className={panelHeader}>
                    <h2>
                      {target.name} · {target.cx} | {target.cy}
                    </h2>
                    <Link
                      className="font-normal text-swu-muted hover:text-swu-accent"
                      to={`/starmap?layer=${target.layerId}&x=${target.cx}&y=${target.cy}&front=1`}
                    >
                      {t('Karte →')}
                    </Link>
                  </header>
                  <div className="px-3 py-3">
                    <div className="flex items-baseline justify-between">
                      <span className={styleOf(target.score)[2]}>
                        {styleOf(target.score)[0]} {styleOf(target.score)[1]}
                      </span>
                      <strong className="text-lg tabular-nums">
                        {signed(target.score)}
                      </strong>
                    </div>
                    <ControlBar score={target.score} />
                    <div className="flex justify-between text-swu-muted">
                      <span>{t('Imperium')}</span>
                      <span>{t('Rebellenallianz')}</span>
                    </div>
                  </div>
                  <div
                    data-tutorial="mission-limit"
                    className="grid grid-cols-2 divide-x divide-swu-border/60 border-t border-swu-border/60"
                  >
                    <Limit
                      label={t('Deine Punkte heute')}
                      used={target.used}
                      max={PERSONAL_LIMIT}
                    />
                    <Limit
                      label={t('{{value}} in {{name}}', { value: target.faction === 1 ? t('Rebellenallianz') : t('Imperium'), name: target.name })}
                      used={target.factionUsed}
                      max={FACTION_LIMIT}
                    />
                  </div>
                </section>
                <section className={panel} data-tutorial="mission-list">
                  <header className={panelHeader}>
                    <h2>{t('Aufträge')}</h2>
                    <span className="font-normal text-swu-muted">
                      {t('Verfallen um 03:00 Uhr')}
                    </span>
                  </header>
                  <div className="divide-y divide-swu-border/60">
                    {(Object.keys(MISSION_TEXT) as FrontMissionKind[]).map(
                      (kind) => (
                        <Mission
                          key={kind}
                          target={target}
                          kind={kind}
                          planned={planned}
                          busy={locked}
                          submit={(path) => {
                            if (!selected)
                              setParams(
                                { system: String(target.systemId) },
                                { replace: true },
                              );
                            void submit(path);
                          }}
                        />
                      ),
                    )}
                  </div>
                </section>
                <FrontTourButton target={target} />
              </>
            ) : (
              <p>{t('Dieses Ziel ist nicht verfügbar.')}</p>
            )}
            <History entries={history} />
          </div>
        </div>
      )}
    </div>
  );
}
