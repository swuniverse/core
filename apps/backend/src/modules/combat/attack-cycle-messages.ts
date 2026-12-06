import type { CombatReportDto } from '@swuniverse/shared';
import { Spacecraft, SpacecraftKind } from '../spacecraft/entities/spacecraft.entity';
import { MessageFolder } from '../messaging/message-folder';
import type { MessagingService } from '../messaging/messaging.service';
import { spacecraftMessageTarget } from '../spacecraft/spacecraft-status.util';
import { fightLogFor } from './fight-log-messages';

/** STU `ColonyDefendingBattleParty::getAlertDescription`. */
export const COLONY_DEFENSE_DESCRIPTION = '[b][color=orange]Kolonie-Verteidigung[/color][/b]';

/**
 * STU `AlertReactionFacade::performAttackCycle` messages: each side gets the
 * fight log in the other player's name. `alerted` leads the reacting party
 * (alert or colony defense).
 */
export async function sendAttackCycleMessages(
  messaging: Pick<MessagingService, 'sendFromPlayer'>,
  {
    description,
    alerted,
    incomingUserId,
    sector,
    participants,
    report,
  }: {
    description: string;
    alerted: Spacecraft;
    incomingUserId: number;
    sector: string;
    participants: Spacecraft[];
    report: CombatReportDto;
  },
): Promise<void> {
  const owners = new Map(participants.map((ship) => [ship.id, ship.userId]));
  const body = (userId: number) => `, Kampf in Sektor ${sector}\n${fightLogFor(report, owners, userId)}`;
  await messaging.sendFromPlayer(
    incomingUserId,
    alerted.userId,
    `Eigene Schiffe auf ${description}${body(alerted.userId)}`,
    alerted.kind === SpacecraftKind.STATION ? MessageFolder.STATION : MessageFolder.SHIP,
    report.outcome.destroyedShipIds.includes(alerted.id) ? undefined : spacecraftMessageTarget(alerted),
  );
  await messaging.sendFromPlayer(
    alerted.userId,
    incomingUserId,
    `Fremde Schiffe auf ${description}${body(incomingUserId)}`,
    MessageFolder.SHIP,
  );
}
