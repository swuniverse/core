import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  ColonyBuildingLimitDto,
  ColonyBuildingPreviewDto,
} from '@swuniverse/shared';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyOwnershipService } from './colony-ownership.service';
import {
  ColonyInternalSummary,
  ColonyStatsService,
  getColonyChangeable,
} from './colony-stats.service';
import { NO_BALANCE_MODIFIERS } from './colony-balance';
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';
import { ColonyField } from './entities/colony-field.entity';
import { Colony } from './entities/colony.entity';

@Injectable()
export class ColonyBuildingPreviewService {
  constructor(
    private readonly ownership: ColonyOwnershipService,
    private readonly stats: ColonyStatsService,
    private readonly gameData: GameDataService,
    @InjectRepository(ColonyField)
    private readonly fields: Repository<ColonyField>,
    @Optional() private readonly modifiersLoader?: ColonyBalanceModifiersLoader,
  ) {}

  /** STU `buildingPreview.twig`: limits and the balance once the building runs on the field. */
  async preview(
    userId: number,
    colonyId: number,
    buildingId: number,
    fieldIndex?: number,
  ): Promise<ColonyBuildingPreviewDto> {
    const colony = await this.ownership.findOwnedColony(colonyId, userId);
    const building = this.gameData.getBuilding(buildingId);
    if (!building) throw new NotFoundException('Gebäude nicht gefunden.');
    const field =
      fieldIndex == null
        ? null
        : colony.fields.find((candidate) => candidate.fieldIndex === fieldIndex);
    if (field === undefined) throw new NotFoundException('Feld nicht gefunden.');

    // Same limit sources as ColonyConstructionService.checkBuildingLimits.
    const colonyLimit = building.colonyLimit ?? 0;
    const accountLimit = building.globalLimit ?? 0;
    const limit = (current: number, max: number): ColonyBuildingLimitDto => ({
      current,
      max,
    });

    const built = { isActive: true, isBuilding: false, buildingId };
    const planned = {
      ...colony,
      fields: field
        ? colony.fields.map((candidate) =>
            candidate === field ? { ...candidate, ...built } : candidate,
          )
        : [...colony.fields, { id: -1, fieldIndex: -1, ...built }],
    } as Colony;
    // Planning summaries derive housing and employment from the buildings, like the sandbox.
    const baseHousing =
      (getColonyChangeable(colony).maxPopulation ?? 0) -
      this.stats.calculateSummary(colony).housingBonus;
    const modifiers = (await this.modifiersLoader?.boostsForUser(colony.userId)) ?? NO_BALANCE_MODIFIERS;
    const current = this.stats.calculatePlanningSummary(colony, baseHousing, modifiers);
    const preview = this.stats.calculatePlanningSummary(planned, baseHousing, modifiers);
    const production = (summary: ColonyInternalSummary) =>
      new Map([...summary.productionDelta, ...summary.depositDelta]);
    const currentProduction = production(current);
    const previewProduction = production(preview);

    return {
      limits: {
        colony:
          colonyLimit > 0
            ? limit(
                colony.fields.filter((f) => f.buildingId === buildingId).length,
                colonyLimit,
              )
            : null,
        account:
          accountLimit > 0
            ? limit(
                await this.fields.count({
                  where: { buildingId, colony: { userId } },
                }),
                accountLimit,
              )
            : null,
      },
      energy: {
        current: current.effectiveState.energy.delta,
        preview: preview.effectiveState.energy.delta,
      },
      housing: {
        current: current.effectiveState.population.maxHousing,
        preview: preview.effectiveState.population.maxHousing,
      },
      storage: {
        current: current.effectiveStorageMax,
        preview: preview.effectiveStorageMax,
      },
      workers: {
        current: current.effectiveState.population.workers,
        preview: preview.effectiveState.population.workers,
      },
      commodities: [
        ...new Set([...currentProduction.keys(), ...previewProduction.keys()]),
      ]
        .sort((a, b) => a - b)
        .map((commodityId) => ({
          commodityId,
          name:
            this.gameData.getCommodity(commodityId)?.name ??
            `Ware #${commodityId}`,
          current: currentProduction.get(commodityId) ?? 0,
          preview: previewProduction.get(commodityId) ?? 0,
        }))
        .filter((entry) => entry.current !== entry.preview),
    };
  }
}
