import { Injectable, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Colony } from '../colony/entities/colony.entity';
import { GameDataService } from '../game-data/game-data.service';
import { ResearchRewardGrantService } from '../research/research-reward-grant.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { commissionShip, resolveShipFit } from './ship-commissioning';
import { ShipClassDiscoveryService } from './ship-class-discovery.service';

export type ResearchRewardShipResult =
  | { outcome: 'no-mapping' | 'already-granted' | 'no-colony' }
  | { outcome: 'granted'; shipId: number; shipClassName: string };

/**
 * Spawns the explicitly mapped reward ship of a completed research in the
 * orbit of the player's oldest colony. Reserve, ship, modules, crew and grant
 * completion are persisted in one transaction; the grant row is the
 * idempotency boundary.
 */
@Injectable()
export class ResearchRewardShipService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly grantService: ResearchRewardGrantService,
    @Optional() private readonly shipClassDiscovery?: ShipClassDiscoveryService,
  ) {}

  async grantShipReward(
    userId: number,
    techId: number,
  ): Promise<ResearchRewardShipResult> {
    const result = await this.spawnRewardShip(userId, techId);
    await this.discoverRewardHull(userId, techId);
    return result;
  }

  /**
   * STU `ResearchState::createDatabaseEntries`: completing the research files
   * the unlocked hull in the database, independent of the ship spawn.
   * shortcut: only `shipReward` hulls; game-data maps no other research→database entries yet.
   */
  private async discoverRewardHull(userId: number, techId: number): Promise<void> {
    const key = this.gameData.getTech(techId)?.shipReward?.shipClassKey;
    if (!key || !this.shipClassDiscovery) return;
    const shipClass = await this.dataSource
      .getRepository(ShipClassDef)
      .findOneBy({ key });
    if (!shipClass) return;
    await this.shipClassDiscovery.discover({
      userId,
      shipClassId: shipClass.id,
      sourceSpacecraftId: null,
      targetSpacecraftId: null,
      source: 'RESEARCH',
    });
  }

  private spawnRewardShip(
    userId: number,
    techId: number,
  ): Promise<ResearchRewardShipResult> {
    return this.dataSource.transaction(async (manager) => {
      const reserved = await this.grantService.reserve(manager, userId, techId);
      if (reserved.outcome === 'no-mapping') return { outcome: 'no-mapping' };
      if (reserved.outcome === 'already-granted') {
        return { outcome: 'already-granted' };
      }

      const reward = this.gameData.getTech(techId)!.shipReward!;
      const shipClass = await this.resolveShipClass(manager, reward);
      const fit = this.resolveModules(reward);

      // No colony: commit the RESERVED grant only; a later call resumes it.
      const colony = await manager.getRepository(Colony).findOne({
        where: { userId },
        relations: ['systemField'],
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      if (!colony?.systemFieldId) return { outcome: 'no-colony' };
      const location = await manager
        .getRepository(SpaceLocation)
        .findOneBy({ systemFieldId: colony.systemFieldId });
      if (!location) return { outcome: 'no-colony' };

      const ship = await commissionShip(manager, this.gameData, {
        hull: shipClass,
        name: shipClass.name,
        userId,
        locationId: location.id,
        fit,
        load: 'FULL',
        crew: 'CREATE',
      });
      await this.grantService.complete(manager, userId, techId);
      return {
        outcome: 'granted',
        shipId: ship.id,
        shipClassName: shipClass.name,
      };
    });
  }

  private async resolveShipClass(
    manager: EntityManager,
    reward: { shipClassKey: string },
  ): Promise<ShipClassDef> {
    const shipClass = await manager
      .getRepository(ShipClassDef)
      .findOneBy({ key: reward.shipClassKey });
    if (!shipClass) {
      throw new Error(`Reward ship class not found: ${reward.shipClassKey}`);
    }
    return shipClass;
  }

  private resolveModules(reward: {
    moduleSelections: Array<{ slotId: string; commodityId: number }>;
  }) {
    for (const selection of reward.moduleSelections) {
      const item = this.gameData.getFabricationItemByOutputCommodity(
        selection.commodityId,
      );
      if (!item?.moduleType || !item.shipyardType) {
        throw new Error(
          `Reward commodity #${selection.commodityId} is not a ship module`,
        );
      }
    }
    return resolveShipFit(this.gameData, reward.moduleSelections);
  }
}
