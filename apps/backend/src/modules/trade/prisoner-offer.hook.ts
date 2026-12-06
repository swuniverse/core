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

/** Hutt points live in the Hutt daily module, which depends on trade; it registers its granter here. */
type PointsGranter = (userId: number, count: number) => Promise<void>;
let pointsGranter: PointsGranter | null = null;

export function registerHuttenPointsGranter(next: PointsGranter | null): void {
  pointsGranter = next;
}

export async function grantHuttenPoints(userId: number, count: number): Promise<void> {
  await pointsGranter?.(userId, count);
}
