import { Injectable } from '@nestjs/common';
import { MessagingService, type TransactionalNotifications } from '../messaging/messaging.service';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { PrestigeService } from '../prestige/prestige.service';
import { CartographyPlanService, regionTarget, systemTarget } from './cartography-plan.service';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';
import type { Spacecraft } from './entities/spacecraft.entity';
import type { FlightConsequence, FlightConsequenceField } from './flight-consequence-pipeline';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { spacecraftMessageTarget } from './spacecraft-status.util';

const REQUIRED_SYSTEMS = ['ASTROMETRY_LAB', 'SHORT_RANGE_SENSORS', 'LONG_RANGE_SENSORS'] as const;

/** STU `PostFlightAstroMappingConsequence`: a qualified ship claims the measure point it reaches. */
@Injectable()
export class CartographyArrivalConsequence implements FlightConsequence {
  constructor(
    private readonly plans: CartographyPlanService,
    private readonly crewEnhancement: CrewEnhancementService,
    private readonly prestige: PrestigeService,
    private readonly messaging: MessagingService,
    private readonly runtimeState: SpacecraftRuntimeStateService,
  ) {}

  async onEnterField(
    ship: Spacecraft,
    field: FlightConsequenceField,
    _messages: string[],
    transaction?: TransactionalNotifications,
  ): Promise<void> {
    const inGalaxy = 'cx' in field;
    const targetId = inGalaxy ? field.regionId : field.starSystemId;
    if (targetId == null) return;
    const systems = this.runtimeState.initialize(ship);
    if (!REQUIRED_SYSTEMS.every((key) => systems[key]?.active && systems[key].integrity > 0)) return;

    const target = inGalaxy ? regionTarget(targetId) : systemTarget(targetId);
    const manager = transaction?.manager;
    const result = await this.plans.claimArrived(ship.userId, target, field.id, manager);
    if (!result.claimed) return;

    await this.crewEnhancement.enhanceSpacecraft(ship.id, CrewEnhancementEvent.REACH_ASTRO_WAYPOINT, manager);
    await this.prestige.change(
      ship.userId,
      STU_PRESTIGE.CARTOGRAPHY_MEASUREMENT_POINT,
      'Kartographie-Messpunkt erreicht',
      manager,
    );
    // STU `getSectorString`: `x|y`, in a system `x|y (Name-System)`.
    const sector = inGalaxy
      ? `${field.cx}|${field.cy}`
      : `${field.sx}|${field.sy} (${(field.starSystem ?? (await manager?.findOneBy(StarSystem, { id: field.starSystemId })))?.name ?? '?'}-System)`;
    const key = inGalaxy ? 'cartography-region' : 'cartography';
    const send = (text: string, deliveryKey: string) =>
      this.messaging.sendSystem(
        ship.userId,
        text,
        deliveryKey,
        undefined,
        spacecraftMessageTarget(ship),
        false,
        transaction,
      );
    await send(
      // STU: `Die %s hat einen Kartographierungs-Messpunkt erreicht: %s`.
      `Die ${ship.name} hat einen Messpunkt der ${inGalaxy ? 'Regionskartographie' : 'Systemkartographie'} erreicht: ${sector}.`,
      `${key}-measurement:${ship.userId}:${targetId}:${field.id}`,
    );
    if (result.completed) {
      await send(
        'Alle Messpunkte wurden erreicht. Die Kartographie kann finalisiert werden.',
        `${key}-measured:${ship.userId}:${targetId}`,
      );
    }
  }

  onTick(): void {
    // Measure points are only claimed on arrival.
  }
}
