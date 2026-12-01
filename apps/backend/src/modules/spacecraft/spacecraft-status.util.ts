import { MessageTargetKind, type MessageTarget } from '@swuniverse/shared';

/**
 * Reads the status without type narrowing: consequences such as anomalies
 * may destroy a spacecraft after an earlier status check.
 */
export function isSpacecraftDestroyed(ship: { status: string }): boolean {
  return ship.status === 'DESTROYED';
}

/** „ansehen“ target of the recipient's own spacecraft; none once it is destroyed. */
export function spacecraftMessageTarget(ship: {
  id: number;
  status: string;
}): MessageTarget | undefined {
  return isSpacecraftDestroyed(ship)
    ? undefined
    : { kind: MessageTargetKind.SPACECRAFT, id: ship.id };
}
