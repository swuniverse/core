/**
 * Decouples the places where a prisoner enters the game from the trade module: the offer service registers
 * itself, the source (seasonal bounty hunter) only announces the player.
 */
type Listener = (userId: number) => Promise<void> | void;
let listener: Listener | null = null;

export function registerPrisonerListener(next: Listener | null): void {
  listener = next;
}

/** Never throws: the offers also open at the nightly maintenance if this is missed. */
export function notifyPrisonerGranted(userId: number): void {
  void Promise.resolve()
    .then(() => listener?.(userId))
    .catch(() => undefined);
}
