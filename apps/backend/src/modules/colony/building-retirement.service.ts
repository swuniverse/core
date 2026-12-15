import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { GatedBootstrap } from '../deployment/gated-bootstrap.decorator';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyConstructionService } from './colony-construction.service';
import { ColonyField } from './entities/colony-field.entity';
import { Colony } from './entities/colony.entity';

/**
 * Building lines that are paused: Trainingshalle / Blaster-Schießstand and
 * Außencamp → Exotarium → Freizeitpark with the imperial counterparts. Their
 * research is hidden; standing buildings are torn down with a full refund.
 * The arenas (Grav-Ball-/Sport-Arena, Jagd-/Fischgründe, 2501/2502/2511/2512)
 * are not retired: they were farm upgrades and keep their ids as Gen-Farms.
 */
export function isRetiredBuildingId(buildingId: number, data: Pick<GameDataService, 'getBuilding'>): boolean {
  return data.getBuilding(buildingId)?.isRetired === true;
}

@Injectable()
export class BuildingRetirementService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BuildingRetirementService.name);

  constructor(
    @InjectRepository(ColonyField)
    private readonly fieldRepo: Repository<ColonyField>,
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    private readonly gameData: GameDataService,
    private readonly construction: ColonyConstructionService,
  ) {}

  @GatedBootstrap()
  async onApplicationBootstrap(): Promise<void> {
    try {
      const retired = await this.retireBuildings();
      if (retired > 0) this.logger.log(`Retired ${retired} paused leisure buildings`);
    } catch (error) {
      this.logger.error(
        `Building retirement failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /** Tears down every standing or planned building of a retired line. Idempotent. */
  async retireBuildings(): Promise<number> {
    const ids = this.gameData
      .getAllBuildings()
      .map((building) => building.id)
      .filter((id) => isRetiredBuildingId(id, this.gameData));
    if (ids.length === 0) return 0;
    const fields = await this.fieldRepo.find({
      where: { buildingId: In(ids) },
      select: { id: true, colonyId: true },
    });
    const colonyIds = [...new Set(fields.map((field) => field.colonyId))];
    let retired = 0;
    for (const colonyId of colonyIds) {
      const colony = await this.colonyRepo.findOne({
        where: { id: colonyId },
        relations: ['fields', 'storage', 'stats', 'changeable', 'starSystem', 'systemField', 'celestialObject'],
      });
      if (!colony || colony.userId == null) continue;
      for (const field of colony.fields ?? []) {
        if (field.buildingId == null || !isRetiredBuildingId(field.buildingId, this.gameData)) continue;
        const definition = this.gameData.getBuilding(field.buildingId);
        if (!definition) continue;
        await this.construction.retireBuilding(colony, field, definition);
        retired += 1;
      }
    }
    return retired;
  }
}
