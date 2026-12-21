import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { User } from '../auth/user.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { ColonyStatsService } from '../colony/colony-stats.service';
import { colonySectorString, resolveColonyLocation } from '../colony/colony-location';
import { Colony } from '../colony/entities/colony.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import {
  Spacecraft,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { resolveSpacecraftLocation, spacecraftSectorString } from '../spacecraft/spacecraft-field';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import type {
  ColonyStockRecord,
  MemberOperationsReader,
  MemberOperationsRecord,
} from './member-operations.port';

/**
 * Read-only {@link MemberOperationsReader} over the existing colony, ship,
 * crew and user data. Every kind of data is loaded with one query for all
 * requested players; the crew limit comes from the colony module.
 */
@Injectable()
export class TypeOrmMemberOperationsReader implements MemberOperationsReader {
  constructor(
    private readonly dataSource: DataSource,
    private readonly crew: ColonyCrewService,
    private readonly stats: ColonyStatsService,
    private readonly gameData: GameDataService,
  ) {}

  async colonyStock(colonyId: number): Promise<ColonyStockRecord | null> {
    const manager = this.dataSource.manager;
    const colony = await manager.findOne(Colony, {
      where: { id: colonyId, isAbandoned: false },
    });
    if (!colony || colony.userId == null) return null;
    const rows = await manager.find(ColonyStorage, {
      where: { colonyId },
      order: { commodityId: 'ASC' },
    });
    return {
      colonyId,
      userId: colony.userId,
      items: rows
        .filter((row) => row.amount > 0)
        .map((row) => ({
          commodityId: row.commodityId,
          name:
            this.gameData.getCommodity(row.commodityId)?.name ??
            `Ware ${row.commodityId}`,
          amount: row.amount,
        })),
    };
  }

  async memberOperations(userIds: number[]): Promise<MemberOperationsRecord[]> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return [];
    const manager = this.dataSource.manager;
    const [users, colonies, ships, assignments] = await Promise.all([
      manager.find(User, { where: { id: In(ids) } }),
      manager.find(Colony, {
        where: { userId: In(ids) },
        relations: ['fields', 'changeable', 'systemField', 'starSystem'],
        order: { id: 'ASC' },
      }),
      manager.find(Spacecraft, {
        where: { userId: In(ids) },
        relations: ['location', 'location.systemField', 'location.systemField.starSystem', 'location.galaxyField'],
        order: { id: 'ASC' },
      }),
      manager
        .createQueryBuilder(CrewAssignment, 'ca')
        .select('ca.userId', 'userId')
        .addSelect('COUNT(*)', 'cnt')
        .where('ca.userId IN (:...ids)', { ids })
        .groupBy('ca.userId')
        .getRawMany<{ userId: number; cnt: string }>(),
    ]);
    const liveShips = ships.filter(
      (ship) => ship.status !== SpacecraftStatus.DESTROYED,
    );
    const classIds = [...new Set(liveShips.map((s) => s.shipClassId))];
    const classes = classIds.length
      ? await manager.find(ShipClassDef, { where: { id: In(classIds) } })
      : [];
    const className = new Map(classes.map((c) => [c.id, c.name]));
    const assigned = new Map(assignments.map((a) => [a.userId, Number(a.cnt)]));
    const userById = new Map(users.map((u) => [u.id, u]));

    return ids.map((userId) => {
      // Like ColonyCrewService.getGlobalCrewLimit, the limit covers every
      // colony of the owner; the overview lists only the active ones.
      const allOwn = colonies.filter((c) => c.userId === userId);
      const own = allOwn.filter((c) => !c.isAbandoned);
      return {
        userId,
        lastActiveAt: userById.get(userId)?.lastActiveAt ?? null,
        crew: {
          assigned: assigned.get(userId) ?? 0,
          limit: this.crew.sumLocalCrewLimits(allOwn),
        },
        colonies: own.map((colony) => {
          const state = this.stats.calculateSummary(colony).effectiveState;
          return {
            id: colony.id,
            name: colony.name,
            location: resolveColonyLocation(colony),
            sector: colonySectorString(colony),
            energy: state.energy.current,
            energyMax: state.energy.max,
            storageUsed: state.storage.current,
            storageMax: state.storage.max,
            population: state.population.current,
            populationMax: state.population.maxHousing,
          };
        }),
        ships: liveShips
          .filter((ship) => ship.userId === userId)
          .map((ship) => ({
            id: ship.id,
            name: ship.name,
            shipClassId: ship.shipClassId,
            shipClassName: className.get(ship.shipClassId) ?? 'Unbekannt',
            location: resolveSpacecraftLocation(ship),
            sector: spacecraftSectorString(ship),
          })),
      };
    });
  }
}
