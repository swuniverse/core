import { isRpgHidden } from './rpg-visibility';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  SpacecraftCommunicationRecipientDto,
  SpacecraftDistressSignalDto,
} from '@swuniverse/shared';
import { In, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { resolveColonyLocation } from '../colony/colony-location';
import { MessagingService } from '../messaging/messaging.service';
import { GameGateway } from '../websocket/game.gateway';
import { WsEventType } from '@swuniverse/shared';
import { ShipDistressSignal } from './entities/ship-distress-signal.entity';
import { ShipLogEntry } from './entities/ship-log-entry.entity';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';
import {
  buildNearbyInteractionContext,
  decideNearbyInteraction,
} from './nearby-interaction';
import {
  resolveSpacecraftLocation,
  sameSpaceLocation,
} from './spacecraft-field';
import { isCloaked } from './spacecraft-cloak';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { RelationshipResolverService } from '../alliance/relationship-resolver.service';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';

const BROADCAST_COOLDOWN_MS = 30_000;

@Injectable()
export class SpacecraftCommunicationService {
  constructor(
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(ShipLogEntry)
    private readonly logRepo: Repository<ShipLogEntry>,
    @InjectRepository(ShipDistressSignal)
    private readonly distressRepo: Repository<ShipDistressSignal>,
    private readonly messaging: MessagingService,
    private readonly gateway: GameGateway,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly relationships: RelationshipResolverService,
    private readonly crewEnhancement: CrewEnhancementService,
  ) {}

  private async requireShip(
    shipId: number,
    userId: number,
    withLocation = false,
  ) {
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: withLocation
        ? ['location', 'location.galaxyField', 'location.systemField']
        : undefined,
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Schiff ist zerstört');
    }
    return ship;
  }

  async getRecipients(
    shipId: number,
    userId: number,
  ): Promise<SpacecraftCommunicationRecipientDto[]> {
    const ship = await this.requireShip(shipId, userId, true);
    const field = resolveSpacecraftLocation(ship);
    if (!field) return [];
    const candidates = new Map<
      number,
      SpacecraftCommunicationRecipientDto['source']
    >();
    const systemField = field.scope === 'SYSTEM' ? field : null;
    const colonies = !systemField
      ? []
      : await this.colonyRepo.find({
          where: [
            { systemField: { starSystemId: systemField.systemId } },
            // Explicit fallback while legacy colony coordinates remain stored.
            { starSystemId: systemField.systemId },
          ],
          relations: ['systemField'],
        });
    for (const colony of colonies) {
      const colonyLocation = resolveColonyLocation(colony);
      if (
        colony.userId != null &&
        colony.userId !== userId &&
        systemField != null &&
        colonyLocation != null &&
        colonyLocation.systemId === systemField.systemId &&
        Math.max(
          Math.abs(colonyLocation.x - systemField.x),
          Math.abs(colonyLocation.y - systemField.y),
        ) <= 1
      ) {
        candidates.set(colony.userId, 'COLONY');
      }
    }
    const ships = await this.shipRepo.find({
      where:
        field.scope === 'SYSTEM'
          ? {
              location: {
                systemField: { starSystemId: field.systemId },
              },
            }
          : {
              location: {
                galaxyField: { layerId: field.layerId },
              },
            },
      relations: ['location', 'location.galaxyField', 'location.systemField'],
    });
    for (const other of ships) {
      const otherField = resolveSpacecraftLocation(other);
      if (
        other.userId !== userId &&
        !isRpgHidden(other) &&
        !isCloaked(other) &&
        other.status !== SpacecraftStatus.DESTROYED &&
        otherField?.scope === field.scope &&
        (field.scope === 'SYSTEM'
          ? otherField.scope === 'SYSTEM' &&
            otherField.systemId === field.systemId
          : otherField.scope === 'GALAXY' &&
            otherField.layerId === field.layerId) &&
        Math.max(
          Math.abs(otherField.x - field.x),
          Math.abs(otherField.y - field.y),
        ) <= 1
      ) {
        candidates.set(
          other.userId,
          candidates.get(other.userId) ?? 'SPACECRAFT',
        );
      }
    }
    if (candidates.size === 0) return [];
    const users = await this.userRepo.findBy({
      id: In([...candidates.keys()]),
    });
    return users.map((user) => ({
      userId: user.id,
      username: user.username,
      source: candidates.get(user.id)!,
    }));
  }

  /**
   * Quick PM with context: source = own ship/station (path id), target = a
   * foreign ship/station or (`COLONY`) a foreign colony on the same field.
   * The target owner becomes the recipient.
   */
  async sendNearbyMessage(
    shipId: number,
    userId: number,
    targetId: number,
    body: string,
    targetType: 'SPACECRAFT' | 'COLONY' = 'SPACECRAFT',
  ) {
    const source = await this.requireShip(shipId, userId, true);
    const target =
      targetType === 'COLONY'
        ? await this.requireNearbyColony(source, userId, targetId)
        : await this.requireNearbySpacecraft(source, userId, targetId);
    const text = body.trim();
    if (!text || text.length > 1000) {
      throw new BadRequestException(
        'Nachricht muss 1 bis 1000 Zeichen enthalten',
      );
    }
    const field = resolveSpacecraftLocation(source);
    const coordinates = field ? `${field.x}|${field.y}` : '?';
    await this.messaging.send(
      userId,
      target.userId,
      `${source.name} sendet an ${target.name} in Sektor ${coordinates}:\n\n${text}`,
    );
    await this.logRepo.save(
      this.logRepo.create({
        spacecraftId: source.id,
        authorId: userId,
        body: `[DIRECT:${target.logTag}] ${text}`,
        // A message to one player must not show up in other players' scans.
        isPrivate: true,
      }),
    );
    // The PM is already delivered; an XP failure must not invite a resend.
    await this.awardForeignContactExperience(source, target.userId).catch((error: unknown) =>
      new Logger(SpacecraftCommunicationService.name).error('Crew experience for nearby message failed', error),
    );
    return { delivered: true };
  }

  private async requireNearbySpacecraft(source: Spacecraft, userId: number, targetShipId: number) {
    const target = await this.shipRepo.findOne({
      where: { id: targetShipId },
      relations: ['location', 'location.galaxyField', 'location.systemField'],
    });
    if (
      !target ||
      target.status === SpacecraftStatus.DESTROYED ||
      target.userId === userId
    ) {
      throw new BadRequestException('Empfänger nicht verfügbar');
    }
    const context = buildNearbyInteractionContext(
      source,
      this.runtimeState.initialize(source),
      target,
      this.runtimeState.initialize(target),
    );
    const decision = decideNearbyInteraction('MESSAGE', context);
    if (!decision.allowed) {
      throw new BadRequestException(
        !context.samePosition
          ? 'Empfänger befindet sich nicht auf diesem Feld'
          : context.sourceInHyperspace || context.targetInHyperspace
            ? 'Nachrichten sind im Hyperraum nicht möglich'
            : (decision.reason ?? 'Nachricht nicht möglich'),
      );
    }
    return { userId: target.userId, name: target.name, logTag: `${target.id}` };
  }

  /** STU ship → colony PM: a foreign colony whose orbit is the source's field. */
  private async requireNearbyColony(source: Spacecraft, userId: number, colonyId: number) {
    const colony = await this.colonyRepo.findOne({
      where: { id: colonyId },
      relations: ['systemField'],
    });
    if (!colony || colony.userId == null || colony.userId === userId || colony.isAbandoned) {
      throw new BadRequestException('Empfänger nicht verfügbar');
    }
    if (!sameSpaceLocation(resolveSpacecraftLocation(source), resolveColonyLocation(colony))) {
      throw new BadRequestException('Empfänger befindet sich nicht auf diesem Feld');
    }
    return { userId: colony.userId, name: colony.name, logTag: `COLONY:${colony.id}` };
  }

  /**
   * STU `QuickPmCrewExperience`: own ship/station to a non-NPC, non-friend
   * owner on the same field (checked above). Friend from the sender's view.
   */
  private async awardForeignContactExperience(source: Spacecraft, recipientId: number) {
    const [recipient, stance] = await Promise.all([
      this.userRepo.findOneBy({ id: recipientId }),
      this.relationships.resolve(source.userId, recipientId),
    ]);
    if (!recipient || recipient.isNpc || stance.isFriend) return;
    await this.crewEnhancement.enhanceSpacecraft(
      source.id,
      CrewEnhancementEvent.FOREIGN_CONTACT_MESSAGE,
    );
  }

  async broadcast(shipId: number, userId: number, body: string) {
    const ship = await this.requireShip(shipId, userId);
    const text = body.trim();
    if (!text || text.length > 1000) {
      throw new BadRequestException(
        'Der Rundruf muss 1 bis 1000 Zeichen enthalten',
      );
    }
    const recent = await this.logRepo.findOne({
      where: { spacecraftId: shipId, authorId: userId },
      order: { createdAt: 'DESC' },
    });
    if (
      recent?.body.startsWith('[BROADCAST]') &&
      Date.now() - recent.createdAt.getTime() < BROADCAST_COOLDOWN_MS
    ) {
      throw new BadRequestException('Rundruf zu häufig, bitte später erneut versuchen');
    }
    const recipients = await this.getRecipients(shipId, userId);
    await Promise.all(
      recipients.map((recipient) =>
        this.messaging.send(
          userId,
          recipient.userId,
          `Broadcast von ${ship.name}:\n${text}`,
        ),
      ),
    );
    await this.logRepo.save(
      this.logRepo.create({
        spacecraftId: shipId,
        authorId: userId,
        body: `[BROADCAST] ${text}`,
      }),
    );
    return { delivered: recipients.length, recipients };
  }

  async listLogs(shipId: number, userId: number, page = 1, limit = 20) {
    await this.requireShip(shipId, userId);
    const [data, total] = await this.logRepo.findAndCount({
      where: { spacecraftId: shipId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total, page, limit };
  }

  async createLog(
    shipId: number,
    userId: number,
    body: string,
    isPrivate = false,
  ) {
    await this.requireShip(shipId, userId);
    const text = body.trim();
    if (!text || text.length > 5000) {
      throw new BadRequestException(
        'Der Logbucheintrag muss 1 bis 5000 Zeichen enthalten',
      );
    }
    return this.logRepo.save(
      this.logRepo.create({
        spacecraftId: shipId,
        authorId: userId,
        body: text,
        isPrivate,
      }),
    );
  }

  async updateLog(
    shipId: number,
    entryId: number,
    userId: number,
    body: string,
    isPrivate?: boolean,
  ) {
    await this.requireShip(shipId, userId);
    const entry = await this.logRepo.findOne({
      where: { id: entryId, spacecraftId: shipId, authorId: userId },
    });
    if (!entry) throw new NotFoundException('Logbucheintrag nicht gefunden');
    const text = body.trim();
    if (!text || text.length > 5000) {
      throw new BadRequestException(
        'Der Logbucheintrag muss 1 bis 5000 Zeichen enthalten',
      );
    }
    if (text !== entry.body) {
      entry.body = text;
      entry.editedAt = new Date();
    }
    if (isPrivate !== undefined) entry.isPrivate = isPrivate;
    return this.logRepo.save(entry);
  }

  async deleteLog(shipId: number, entryId: number, userId: number) {
    await this.requireShip(shipId, userId);
    const result = await this.logRepo.delete({
      id: entryId,
      spacecraftId: shipId,
      authorId: userId,
    });
    if (!result.affected) throw new NotFoundException('Logbucheintrag nicht gefunden');
  }

  async getDistress(shipId: number, userId: number) {
    await this.requireShip(shipId, userId);
    return this.distressRepo.findOne({
      where: { spacecraftId: shipId, active: true },
      order: { startedAt: 'DESC' },
    });
  }

  async startDistress(shipId: number, userId: number, message: string) {
    await this.requireShip(shipId, userId);
    const text = message.trim();
    if (!text || text.length > 250) {
      throw new BadRequestException(
        'Der Notruf muss 1 bis 250 Zeichen enthalten',
      );
    }
    const active = await this.distressRepo.findOne({
      where: { spacecraftId: shipId, active: true },
    });
    if (active) {
      if (active.message === text) return active;
      throw new BadRequestException('Notruf bereits aktiv');
    }
    const signal = await this.distressRepo.save(
      this.distressRepo.create({
        spacecraftId: shipId,
        ownerId: userId,
        message: text,
        active: true,
        stoppedAt: null,
      }),
    );
    this.gateway.emitToAll(WsEventType.DISTRESS_CHANGED, {
      type: 'DISTRESS_CHANGED',
      shipId,
    });
    return signal;
  }

  async stopDistress(shipId: number, userId: number) {
    await this.requireShip(shipId, userId);
    const active = await this.distressRepo.findOne({
      where: { spacecraftId: shipId, active: true },
    });
    if (!active) return { active: false };
    active.active = false;
    active.stoppedAt = new Date();
    await this.distressRepo.save(active);
    this.gateway.emitToAll(WsEventType.DISTRESS_CHANGED, {
      type: 'DISTRESS_CHANGED',
      shipId,
    });
    return active;
  }

  async stopDistressForDestroyedShip(
    shipId: number,
    manager?: {
      findOne: Repository<ShipDistressSignal>['findOne'];
      save: Repository<ShipDistressSignal>['save'];
    },
  ): Promise<void> {
    const repository = manager ?? this.distressRepo;
    const active = await repository.findOne({
      where: { spacecraftId: shipId, active: true },
    });
    if (!active) return;
    active.active = false;
    active.stoppedAt = new Date();
    await repository.save(active);
  }

  async listActiveDistress(
    viewerId: number,
  ): Promise<SpacecraftDistressSignalDto[]> {
    const signals = (
      await this.distressRepo.find({
        where: { active: true },
        relations: [
          'spacecraft',
          'spacecraft.user',
          'spacecraft.location',
          'spacecraft.location.galaxyField',
          'spacecraft.location.galaxyField.layer',
          'spacecraft.location.systemField',
          'spacecraft.location.systemField.starSystem',
          'spacecraft.location.systemField.starSystem.layer',
        ],
        order: { startedAt: 'DESC' },
        take: 100,
      })
    ).filter((signal) => !isRpgHidden(signal.spacecraft));
    const stances = await this.relationships.resolveMany(
      viewerId,
      signals
        .map((signal) => signal.spacecraft.userId)
        .filter((ownerId) => ownerId !== viewerId),
    );
    return signals.map((signal) => {
      const ship = signal.spacecraft;
      const location = resolveSpacecraftLocation(ship);
      const showDetails =
        ship.userId === viewerId || !!stances.get(ship.userId)?.isFriend;
      return {
        id: signal.id,
        message: signal.message,
        startedAt: signal.startedAt.toISOString(),
        sectorLabel: distressSectorLabel(ship),
        details: showDetails
          ? {
              spacecraftId: ship.id,
              shipName: ship.name,
              ownerId: ship.userId,
              ownerName: ship.user?.displayName || ship.user?.username || '',
              locationLabel:
                location?.scope === 'SYSTEM'
                  ? `System ${location.systemId} [${location.x},${location.y}]`
                  : location
                    ? `[${location.x},${location.y}]`
                    : '[?,?]',
            }
          : null,
      };
    });
  }

  async getColonyMessage(shipId: number, userId: number, colonyId: number) {
    const ship = await this.requireShip(shipId, userId, true);
    const colony = await this.colonyRepo.findOne({
      where: { id: colonyId },
      relations: ['celestialObject', 'changeable', 'systemField'],
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    const shipLocation = resolveSpacecraftLocation(ship);
    const colonyLocation = resolveColonyLocation(colony);
    if (!sameSpaceLocation(shipLocation, colonyLocation)) {
      throw new BadRequestException('Die Kolonie befindet sich nicht auf diesem Feld');
    }
    return {
      colonyId,
      colonyName: colony.name,
      planetName: colony.celestialObject?.name ?? colony.name,
      message: colony.changeable?.colonyMessage ?? null,
    };
  }
}

/** Coarse position for foreign distress calls: layer and sector, never the field. */
function distressSectorLabel(ship: Spacecraft): string {
  const galaxyField = ship.location?.galaxyField;
  const system = ship.location?.systemField?.starSystem;
  const point = galaxyField ?? system;
  const layer = galaxyField?.layer ?? system?.layer;
  if (!point || !layer) return 'Unbekannter Sektor';
  const sectorX = Math.floor((point.cx - 1) / layer.sectorSize);
  const sectorY = Math.floor((point.cy - 1) / layer.sectorSize);
  const sector =
    sectorY * Math.ceil(layer.width / layer.sectorSize) + sectorX + 1;
  return `${layer.name} · Sektor ${sector}`;
}
