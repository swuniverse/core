/** Tells every mounted view that its data may be outdated. Views subscribe through `useLiveEffect`. */
type Listener = () => void;

/** Safety net for changes by other players that send no event, e.g. new trade offers. */
export const LIVE_FALLBACK_MS = 60_000;
/** One action often sends several events; views reload once for all of them. */
const COLLECT_MS = 300;

const listeners = new Set<Listener>();
let timer: number | undefined;
let interval: number | undefined;
let offline = false;

/** While the connection is down requests would only fail; reconnecting reloads every view. */
export function setLiveOffline(value: boolean): void {
  offline = value;
}

export function notifyLive(): void {
  // Hidden tabs reload once, when the player returns.
  if (document.hidden || offline) return;
  timer ??= window.setTimeout(() => {
    timer = undefined;
    for (const listener of [...listeners]) listener();
  }, COLLECT_MS);
}

export function subscribeLive(listener: Listener): () => void {
  if (listeners.size === 0) {
    interval = window.setInterval(notifyLive, LIVE_FALLBACK_MS);
    document.addEventListener('visibilitychange', notifyLive);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.clearInterval(interval);
    window.clearTimeout(timer);
    timer = undefined;
    document.removeEventListener('visibilitychange', notifyLive);
  };
}
