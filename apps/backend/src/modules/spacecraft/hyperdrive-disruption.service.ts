import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { GameGateway } from '../websocket/game.gateway';
import { WsEventType, type CombatReportDto } from '@swuniverse/shared';
import { GameEventService } from '../events/game-event.service';
import {
  buildNearbyInteractionContext,
  decideNearbyInteraction,
} from './nearby-interaction';
import {
  resolveSpacecraftLocation,
  sameSpacecraftLocation,
} from './spacecraft-field';
import { InteractionContextService } from './interaction-context.service';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { spacecraftMessageTarget } from './spacecraft-status.util';
import { FieldTransitionExecutor } from './field-transition-executor';

export type HyperdriveDisruptionCause =
  'MANUAL_INTERCEPT' | 'INTERDICTION_FIELD';

@Injectable()
export class HyperdriveDisruptionService {
  constructor(
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly gameGateway: GameGateway,
    private readonly gameEvents: GameEventService,
    private readonly interactionContext: InteractionContextService,
    private readonly messaging: MessagingService,
    private readonly transitions: FieldTransitionExecutor = new FieldTransitionExecutor(),
  ) {}

  async intercept(interceptor: Spacecraft, targetId: number) {
    const target = await this.shipRepo.findOne({
      where: { id: targetId },
      relations: ['location', 'location.galaxyField', 'location.systemField', 'fleet'],
    });
    if (!target || target.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Zielschiff nicht gefunden');
    }
    const interceptorLocation = resolveSpacecraftLocation(interceptor);
    if (
      interceptorLocation?.scope !== 'GALAXY' ||
      interceptor.status !== SpacecraftStatus.IDLE
    ) {
      throw new BadRequestException(
        'Abfänger muss auf einem Galaxiefeld stationär sein',
      );
    }
    const interceptorSystems = this.runtimeState.initialize(interceptor);
    const drive = interceptorSystems.WARPDRIVE;
    const interceptorWasWarped = drive?.active === true;
    if (!drive || drive.integrity <= 0) {
      throw new BadRequestException(
        'Hyperantrieb des Abfängers nicht einsatzbereit',
      );
    }
    const targetDrive = this.runtimeState.initialize(target).WARPDRIVE;
    const targetLocation = resolveSpacecraftLocation(target);
    if (
      targetLocation?.scope !== 'GALAXY' ||
      target.status !== SpacecraftStatus.IDLE ||
      !targetDrive?.active
    ) {
      throw new BadRequestException('Ziel befindet sich nicht im Hyperraum');
    }
    const interactionContext = await this.interactionContext.load(
      interceptor.id,
      target.id,
      ['targetOnVacation'],
    );
    const decision = decideNearbyInteraction(
      'INTERCEPT',
      buildNearbyInteractionContext(
        interceptor,
        interceptorSystems,
        target,
        this.runtimeState.initialize(target),
        interactionContext.targetOnVacation,
      ),
    );
    if (!decision.allowed) {
      throw new BadRequestException(
        decision.reason ?? 'Ziel ist nicht auf diesem Feld',
      );
    }
    // STU `InterceptShipCore::deactivateCloak`.
    const decloaked = interceptorSystems.CLOAK?.active === true;
    if (interceptorSystems.CLOAK) interceptorSystems.CLOAK.active = false;
    const targetFleet = target.fleetId
      ? await this.shipRepo.find({
          where: { fleetId: target.fleetId },
          relations: [
            'location',
            'location.galaxyField',
            'location.systemField',
          ],
        })
      : [target];
    const interceptorFleet = interceptor.fleetId
      ? await this.shipRepo.find({
          where: { fleetId: interceptor.fleetId },
          relations: [
            'location',
            'location.galaxyField',
            'location.systemField',
          ],
        })
      : [interceptor];
    const results = [];
    const targetParty: Spacecraft[] = [];
    const interceptorParty: Spacecraft[] = [interceptor];
    for (const member of targetFleet) {
      if (
        member.status === SpacecraftStatus.DESTROYED ||
        !sameSpacecraftLocation(target, member)
      ) {
        continue;
      }
      targetParty.push(member);
      results.push(
        await this.disrupt(member, {
          cause: 'MANUAL_INTERCEPT',
          interceptor: member.id === target.id ? interceptor : undefined,
        }),
      );
    }
    for (const member of interceptorFleet) {
      if (
        member.id === interceptor.id ||
        member.status === SpacecraftStatus.DESTROYED ||
        !sameSpacecraftLocation(interceptor, member)
      ) {
        continue;
      }
      const drive = this.runtimeState.initialize(member).WARPDRIVE;
      if (drive) drive.active = false;
      await this.shipRepo.save(member);
      interceptorParty.push(member);
    }
    await this.messaging.sendFromPlayer(
      interceptor.userId,
      target.userId,
      target.fleet
        ? `Die Flotte ${target.fleet.name} wurde von der ${interceptor.name} abgefangen`
        : `Die ${target.name} wurde von der ${interceptor.name} abgefangen`,
      MessageFolder.SHIP,
      spacecraftMessageTarget(target),
    );
    // STU: both parties now outside hyperspace face the alerts in shuffled order.
    const exposed = [
      { leader: target, party: targetParty },
      ...(interceptorWasWarped ? [{ leader: interceptor, party: interceptorParty }] : []),
    ];
    if (Math.random() < 0.5) exposed.reverse();
    const combatReports: CombatReportDto[] = [];
    for (const { leader, party } of exposed) combatReports.push(...(await this.transitions.reactInPlace(leader, party)));
    const [result] = results;
    return {
      ...result,
      ...(decloaked && { message: `${interceptor.name}: System Tarnung deaktiviert\n${result.message}` }),
      combatReports: combatReports.length ? combatReports : undefined,
    };
  }

  async disrupt(
    target: Spacecraft,
    input: { cause: HyperdriveDisruptionCause; interceptor?: Spacecraft },
  ) {
    const field = resolveSpacecraftLocation(target);
    if (!field || field.scope !== 'GALAXY') {
      throw new BadRequestException('Hyperraumfeld nicht verfügbar');
    }

    const targetDrive = this.runtimeState.initialize(target).WARPDRIVE;
    if (targetDrive) targetDrive.active = false;

    const interceptor = input.interceptor;
    if (interceptor) {
      const interceptorDrive =
        this.runtimeState.initialize(interceptor).WARPDRIVE;
      if (interceptorDrive) interceptorDrive.active = false;
      await this.shipRepo.save(interceptor);
    }
    await this.shipRepo.save(target);
    const detail = `${target.name} wurde aus dem Hyperraum gezwungen`;
    await this.gameEvents.recordSpacecraft(
      interceptor
        ? `${target.name} wurde von ${interceptor.name} aus dem Hyperraum gezwungen.`
        : detail,
      target,
    );
    if (interceptor) {
      this.gameGateway.emitToUser(
        interceptor.userId,
        WsEventType.SPACECRAFT_EVENT,
        {
          shipId: interceptor.id,
          type: 'HYPERSPACE_INTERCEPTED',
          detail,
        },
      );
    }
    this.gameGateway.emitToUser(target.userId, WsEventType.SPACECRAFT_EVENT, {
      shipId: target.id,
      type: 'HYPERSPACE_FORCED_EXIT',
      detail: `Dein Schiff ${detail}`,
    });
    return {
      intercepted: true,
      targetId: target.id,
      interceptorId: interceptor?.id ?? null,
      cause: input.cause,
      field,
      message: detail,
    };
  }
}
