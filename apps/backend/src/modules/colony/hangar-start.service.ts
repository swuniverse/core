import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User } from '../auth/user.entity';
import { GameDataService } from '../game-data/game-data.service';
import { isFighterYardClass } from '../game-data/ship-class-rules';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { landedBuildPlan, pickLandedShip, restoreTorpedoes } from '../spacecraft/landed-ship';
import { commissionShip } from '../spacecraft/ship-commissioning';
import { COLONIZER_LIMIT_MESSAGE, ownsOperationalColonizer } from '../spacecraft/shipbuilding-core.service';
import { hangarCrewRequired, hangarFit } from '../spacecraft/small-craft-launch';
import { SpacecraftTorpedoService } from '../spacecraft/spacecraft-torpedo.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyOwnershipService } from './colony-ownership.service';
import { deductColonyEnergy, getColonyChangeable } from './colony-stats.service';
import { ColonyStorageService } from './colony-storage.service';
import { COLONY_FUNCTION_IDS } from './colony.constants';
import { Colony } from './entities/colony.entity';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { CrewAssignment } from './entities/crew-assignment.entity';

const writeLock = { mode: 'pessimistic_write' } as const;

/** STU `StartAirfieldShip`: a hull from the colony's storage becomes a crewed, fully loaded ship in orbit. */
@Injectable()
export class HangarStartService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly ownership: ColonyOwnershipService,
    private readonly economy: ColonyEconomyService,
    private readonly storage: ColonyStorageService,
    private readonly torpedoes: SpacecraftTorpedoService,
  ) {}

  /** Either the ship exists and everything is paid, or nothing happened at all. `landedKey` picks a landed ship. */
  async start(colonyId: number, userId: number, shipClassId: number, name?: string, landedKey?: string): Promise<{ colony: Colony; ship: Spacecraft }> {
    const started = await this.dataSource.transaction(async (manager) => {
      // Lock order of the shipyard: player, colony, changeable. It also serialises the colony ship limit.
      await manager.findOne(User, { where: { id: userId }, lock: writeLock });
      await manager.findOne(Colony, { where: { id: colonyId, userId }, lock: writeLock });
      await manager.findOne(ColonyChangeable, { where: { colonyId }, lock: writeLock });
      const colony = await this.ownership.findOwnedColony(colonyId, userId, manager);

      const hull = await manager.findOneBy(ShipClassDef, { id: shipClassId });
      if (!hull || hull.isNpc) throw new BadRequestException('Unknown ship class');
      if (!this.canStart(colony, hull)) throw new BadRequestException('Active airfield required');
      const hangarDef = this.gameData.getHangarShipDef(hull.key);
      if (!hangarDef) throw new BadRequestException('Ship class is not startable from hangar');
      if (hull.isColonizer && (await ownsOperationalColonizer((options) => manager.count(Spacecraft, options), userId))) {
        throw new BadRequestException(COLONIZER_LIMIT_MESSAGE);
      }

      const hullGoods = hangarDef.hangarCommodityId;
      const landed = pickLandedShip(colony.storage?.find((row) => row.commodityId === hullGoods), landedKey);
      const crewRequired = landed?.crewRequired ?? hangarCrewRequired(this.gameData, hull);
      const crew = await manager.find(CrewAssignment, { where: { colonyId }, order: { crewId: 'ASC' }, lock: writeLock });
      if (crew.length < crewRequired) {
        throw new BadRequestException(`Nicht genug ausgebildete Crew: benötigt ${crewRequired}, vorhanden ${crew.length}`);
      }
      const { energy } = getColonyChangeable(colony);
      deductColonyEnergy(colony, hangarDef.startEnergyCost, `Nicht genug Energie: benötigt ${hangarDef.startEnergyCost}, vorhanden ${energy}`);
      for (const cost of [{ commodityId: hullGoods, amount: 1 }, ...(hangarDef.startCosts ?? [])]) {
        const have = colony.storage?.find((row) => row.commodityId === cost.commodityId)?.amount ?? 0;
        if (have < cost.amount) {
          const goods = this.gameData.getCommodity(cost.commodityId)?.name ?? `Ware #${cost.commodityId}`;
          throw new BadRequestException(`Nicht genug ${goods}: benötigt ${cost.amount}, vorhanden ${have}`);
        }
        if (cost.commodityId === hullGoods) await this.storage.takeHull(colony, hullGoods, landed, manager);
        else await this.storage.lowerStorage(colony, cost.commodityId, cost.amount, manager);
      }

      const location = colony.systemFieldId
        ? await manager.findOneBy(SpaceLocation, { systemFieldId: colony.systemFieldId })
        : null;
      if (!location) throw new NotFoundException('Colony star system not found');
      const ship = await commissionShip(manager, this.gameData, {
        hull,
        name: name?.trim() || landed?.name || hull.name,
        userId,
        locationId: location.id,
        buildPlanId: landed ? await landedBuildPlan(manager, landed, userId) : null,
        fit: landed?.fit ?? hangarFit(this.gameData, hull),
        load: 'FULL',
        crew: crew.slice(0, crewRequired),
        crewRequired,
      });
      if (landed) await restoreTorpedoes(manager, ship, landed);
      const changeable = getColonyChangeable(colony);
      changeable.trainedCrew = crew.length - crewRequired;
      await manager.save(ColonyChangeable, changeable);
      await manager.update(Colony, { id: colonyId }, { energy: colony.energy });
      return { colony, ship, hangarDef, landed };
    });

    const { colony, ship, hangarDef, landed } = started;
    // A landed ship keeps the torpedoes it had, a new hull gets the standard load.
    const torpedoType = !landed && hangarDef.defaultTorpedoCommodityId && hangarDef.defaultTorpedoAmount > 0
      ? this.gameData.getTorpedoTypeByCommodity(hangarDef.defaultTorpedoCommodityId)
      : undefined;
    if (torpedoType) {
      try {
        await this.torpedoes.loadFromColony(colony, ship, torpedoType.id, hangarDef.defaultTorpedoAmount);
      } catch {
        // STU starts even if default torpedo loading cannot be fully satisfied.
      }
    }
    return { colony, ship };
  }

  /** The Landefeld starts every hull, the Jägerwerft only fighters and shuttles. */
  private canStart(colony: Colony, hull: ShipClassDef): boolean {
    return (
      this.economy.hasActiveFunction(colony, COLONY_FUNCTION_IDS.AIRFIELD) ||
      (isFighterYardClass(hull) && this.economy.hasActiveFunction(colony, COLONY_FUNCTION_IDS.FIGHTER_SHIPYARD))
    );
  }
}
