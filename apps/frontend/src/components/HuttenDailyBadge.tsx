import { useCallback, useEffect, useRef, useState } from 'react';
import { WsEventType } from '@swuniverse/shared';
import { api } from '../services/api';
import { useSocket } from '../hooks/use-socket';
import { useAuthStore } from '../stores/auth.store';
import { npcTradeNetworkImage } from '../lib/assets';
import { PlayerAvatar } from './PlayerAvatar';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

export type HuttenDailyState =
  | 'NONE'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED';

export type HuttenDaily = {
  state: HuttenDailyState;
  missionKey: string | null;
  title: string | null;
  description: string | null;
  effectLines: string[];
  expiresAt: string | null;
  /** Serverzeit (im Test simuliert): Grundlage für den Countdown. */
  serverNow: string;
  huttenPoints: number;
  pointsToFreePlay: number;
};

/** Der Auftrag ist im Header sichtbar, solange er wartet (OFFERED) oder läuft (ACCEPTED). */
export function isHuttenDailyVisible(daily: HuttenDaily | null): boolean {
  return daily != null && (daily.state === 'OFFERED' || daily.state === 'ACCEPTED');
}

/** `HH:MM:SS` bis zur nächsten Ziehung; nie negativ. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/**
 * Header-Anzeige des Hutten-Auftrags: Avatar des Hutten-NPC mit Countdown bis zur nächsten Ziehung.
 * Ein Klick öffnet den Auftrag (Annehmen/Ablehnen, solange er unbeantwortet ist).
 */
export function HuttenDailyBadge() {
  const user = useAuthStore((s) => s.user);
  const [daily, setDaily] = useState<HuttenDaily | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  // Abstand Serverzeit - Browserzeit, damit der Countdown auch bei simuliertem Datum stimmt.
  const [offsetMs, setOffsetMs] = useState(0);
  const [tick, setTick] = useState(0);
  const reloadedFor = useRef<string | null>(null);

  const accept = useCallback((data: HuttenDaily | undefined) => {
    if (!data || typeof data.state !== 'string') return false;
    setDaily(data);
    const server = data.serverNow ? Date.parse(data.serverNow) : NaN;
    setOffsetMs(Number.isNaN(server) ? 0 : server - Date.now());
    return true;
  }, []);

  const load = useCallback(async () => {
    try {
      accept(await api.get<HuttenDaily>('/hutten-daily/current'));
    } catch {
      // Ohne Auftrag bleibt die Anzeige einfach aus.
    }
  }, [accept]);

  useLiveEffect(() => {
    void load();
  }, [load]);

  useSocket(WsEventType.HUTTEN_DAILY_UPDATED, () => {
    void load();
  });

  const visible = isHuttenDailyVisible(daily);
  useEffect(() => {
    if (!visible) return undefined;
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [visible]);

  void tick; // erzwingt das sekündliche Neuzeichnen des Countdowns
  const now = Date.now() + offsetMs;

  // Frist abgelaufen: neue Ziehung (oder Ende) einmal pro Frist nachladen.
  const expiresAt = daily?.expiresAt ? new Date(daily.expiresAt).getTime() : null;
  useEffect(() => {
    if (!visible || expiresAt == null || now < expiresAt) return;
    if (reloadedFor.current === daily?.expiresAt) return;
    reloadedFor.current = daily?.expiresAt ?? null;
    void load();
  }, [visible, expiresAt, now, load, daily?.expiresAt]);

  if (!user || !daily || !visible) return null;

  const answer = async (action: 'accept' | 'decline') => {
    setPending(true);
    try {
      const data = await api.post<HuttenDaily>(`/hutten-daily/${action}`, {});
      if (!accept(data)) await load();
      if (action === 'decline') setOpen(false);
    } catch {
      await load();
    } finally {
      setPending(false);
    }
  };

  const countdown =
    expiresAt != null ? formatCountdown(expiresAt - now) : '--:--:--';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('Auftrag des Hutten: {{title}}', { title: daily.title ?? '' })}
        className="hidden shrink-0 items-center gap-2 rounded-[3px] border border-swu-border bg-black/20 px-3 hover:bg-white/[0.06] lg:flex"
      >
        <PlayerAvatar
          name={t('Hutten-Kartell')}
          avatar={npcTradeNetworkImage(3)}
          faction={user.faction}
          decorative
          className="size-10"
        />
        <span className="flex flex-col text-left text-xs leading-tight">
          <span className="font-bold text-swu-primary">
            {daily.state === 'OFFERED' ? t('Neuer Auftrag') : t('Auftrag')}
          </span>
          <span className="font-mono text-swu-accent" aria-label={t('Restzeit')}>
            {countdown}
          </span>
        </span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Auftrag des Hutten')}
          className="fixed inset-0 z-[100] grid place-items-center bg-black/80 p-4"
        >
          <section className="w-full min-w-[min(100%,320px)] border border-swu-border bg-swu-bg text-xs md:w-1/3">
            <header className="flex justify-between border-b border-swu-border px-3 py-2">
              <h3 className="font-bold text-swu-primary">{daily.title}</h3>
              <span className="font-mono text-swu-muted">{countdown}</span>
            </header>
            <div className="flex gap-3 p-3">
              <PlayerAvatar
                name={t('Hutten-Kartell')}
                avatar={npcTradeNetworkImage(3)}
                faction={user.faction}
                decorative
                className="size-24"
              />
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-swu-primary">
                {daily.description}
                {daily.effectLines.map((line, index) => (
                  <span key={index} className="mt-2 block text-yellow-400">
                    {line}
                  </span>
                ))}
              </p>
            </div>
            <p className="border-t border-swu-border px-3 py-2 text-swu-muted">
              {t('Hutten-Punkte:')}{' '}<span className="text-swu-primary">{daily.huttenPoints}</span>
              {' '}{t('(noch {{pointsToFreePlay}} bis zum nächsten Freispiel Sabacc)', { pointsToFreePlay: daily.pointsToFreePlay })}
            </p>
            <footer className="flex justify-end gap-2 border-t border-swu-border px-3 py-2">
              {daily.state === 'OFFERED' ? (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void answer('decline')}
                    className="rounded border border-swu-border px-4 py-1.5 font-semibold text-swu-muted transition hover:bg-white/5 disabled:opacity-50"
                  >
                    {t('Ablehnen')}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void answer('accept')}
                    className="rounded border border-swu-accent bg-swu-accent/10 px-4 py-1.5 font-semibold text-swu-accent transition hover:bg-swu-accent/20 disabled:opacity-50"
                  >
                    {t('Annehmen')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded border border-swu-border px-4 py-1.5 font-semibold text-swu-primary transition hover:bg-white/5"
                >
                  {t('Schließen')}
                </button>
              )}
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
