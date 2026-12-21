import type { CartographyPlanService } from './cartography-plan.service';
import type { DepartureConsequence } from './flight-consequence-pipeline';
import type { SpacecraftRepairService } from './spacecraft-repair.service';
import type { SpacecraftTakeoverService } from './spacecraft-takeover.service';

/** STU start-of-flight order: repair, takeover, cartography. They hit towed ships too. */
export const departureConsequences = (
  repairs: SpacecraftRepairService,
  takeovers: SpacecraftTakeoverService,
  cartography: CartographyPlanService,
): DepartureConsequence[] => [
  async (ship, transaction) =>
    repairs.notifyCancelled(
      await repairs.cancelTasks(transaction.manager, [ship.id], true),
      'Der Flug',
      transaction,
    ),
  // STU TakeoverConsequence: a takeover survives when its attacker tows the target along.
  (ship, transaction) =>
    takeovers.cancelForShipsInTransaction([ship.id], transaction, { cause: ', da das Schiff bewegt wurde', keepTowed: true }),
  (ship, transaction) => cartography.resetFinishingForSpacecraft(ship.id, transaction.manager),
];
