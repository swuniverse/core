import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { SpacecraftRuntimeSystemsDto } from '@swuniverse/shared';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { GameDataService } from '../game-data/game-data.service';
import { staffCrewPositions } from '../spacecraft/crew-positions';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { TradePost } from './entities/trade-post.entity';
import { TradePostPresencePolicy } from './trade-post-presence.policy';

const PICKUP_EPS_COST = 1;

/** STU `SalvageCrew`: a ship at a trade post takes the player's waiting crew aboard, with or without license. */
@Injectable()
export class TradeCrewPickupService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly presence: TradePostPresencePolicy,
    private readonly gameData: GameDataService,
  ) {}

  pickUp(shipId: number, userId: number, tradePostId: number): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const lock = { mode: 'pessimistic_write' } as const;
      const post = await manager.findOne(TradePost, { where: { id: tradePostId }, lock });
      if (!post) throw new NotFoundException('Handelsposten nicht gefunden');
      const ship = await manager.findOne(Spacecraft, { where: { id: shipId, userId }, lock });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      const reason = this.presence.reason({ ...ship, runtimeSystems: ship.runtimeSystems as SpacecraftRuntimeSystemsDto }, post, userId);
      if (reason) throw new BadRequestException(reason);

      const aboard = await manager.countBy(CrewAssignment, { spacecraftId: shipId });
      if (aboard < ship.crewRequired) throw new BadRequestException('Nicht genügend Crew vorhanden');
      const waiting = await manager.find(CrewAssignment, { where: { tradePostId, userId }, order: { crewId: 'ASC' }, lock });
      if (!waiting.length) throw new BadRequestException('An diesem Handelsposten wartet keine Crew auf dich');
      if (ship.energy < PICKUP_EPS_COST) throw new BadRequestException(`Zum Bergen der Crew wird ${PICKUP_EPS_COST} Energie benötigt`);
      const boarding = waiting.slice(0, Math.max(0, ship.crewMax - aboard));
      if (!boarding.length) throw new BadRequestException('Nicht genug Crewkapazität');

      for (const member of boarding) Object.assign(member, { tradePostId: null, spacecraftId: shipId, slot: null });
      await manager.save(CrewAssignment, boarding);
      await staffCrewPositions(manager, this.gameData, [shipId]);
      ship.crew = aboard + boarding.length;
      ship.energy -= PICKUP_EPS_COST;
      await manager.save(Spacecraft, ship);
      const left = waiting.length - boarding.length;
      return { message: `${boarding.length} Crewmitglieder kamen an Bord${left ? `, ${left} haben keinen Platz mehr` : ''}` };
    });
  }
}
