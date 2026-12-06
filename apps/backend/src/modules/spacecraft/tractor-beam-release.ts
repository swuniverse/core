import { MessageFolder } from '../messaging/message-folder';
import type { MessagingService } from '../messaging/messaging.service';
import type { Spacecraft } from './entities/spacecraft.entity';
import { spacecraftSectorString } from './spacecraft-field';
import { initializeSpacecraftRuntimeSystems } from './spacecraft-runtime-state.service';

export interface TractorReleaseNotice {
  senderId: number;
  recipientId: number;
  body: string;
}

/** STU `TractorBeamShipSystem::deactivate`: the puller lets go and the beam goes off. The caller saves. */
export function releaseTractorBeam(puller: Spacecraft): void {
  puller.tractoredShipId = null;
  puller.tractoredShip = null;
  const systems = initializeSpacecraftRuntimeSystems(puller);
  if (systems.TRACTOR_BEAM) systems.TRACTOR_BEAM = { ...systems.TRACTOR_BEAM, active: false };
  puller.runtimeSystems = systems;
}

/** STU `TractorBeamShipSystem::deactivate` PM; needs the puller's location with its fields. */
export function tractorReleaseNotice(
  puller: Pick<Spacecraft, 'userId' | 'location'>,
  target: Pick<Spacecraft, 'userId' | 'name'>,
): TractorReleaseNotice {
  return {
    senderId: puller.userId,
    recipientId: target.userId,
    body: `Der auf die ${target.name} gerichtete Traktorstrahl wurde in Sektor ${spacecraftSectorString(puller)} deaktiviert`,
  };
}

/** Send after the releasing transaction committed. */
export async function sendTractorReleaseNotices(
  messaging: Pick<MessagingService, 'sendFromPlayer'>,
  notices: readonly TractorReleaseNotice[],
): Promise<void> {
  for (const { senderId, recipientId, body } of notices) {
    await messaging.sendFromPlayer(senderId, recipientId, body, MessageFolder.SHIP);
  }
}

/** Relations `tractorReleaseNotice` reads from the puller. */
export const TRACTOR_RELEASE_LOCATION_RELATIONS = {
  location: { galaxyField: true, systemField: { starSystem: true } },
} as const;
