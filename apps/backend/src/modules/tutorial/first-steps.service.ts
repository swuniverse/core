import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { FirstStepDto } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import { COLONY_BUILDING_ID_SETS } from '../colony/colony.constants';
import { GameDataService } from '../game-data/game-data.service';
import { buildFirstSteps, type FirstStepsState } from './first-steps';

@Injectable()
export class FirstStepsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
  ) {}

  /** The player's first steps, or null while their tutorials are switched off. */
  async getFirstSteps(userId: number): Promise<FirstStepDto[] | null> {
    const [state]: Array<FirstStepsState & { enabled: boolean }> = await this.dataSource.query(
      `SELECT
         EXISTS (SELECT 1 FROM user_tutorial_progress p WHERE p."userId" = $1) AS "enabled",
         (SELECT f."startResearchTechId" FROM users u JOIN factions f ON f.id = u."factionId"
           WHERE u.id = $1) AS "startResearchTechId",
         (SELECT MIN(c.id) FROM colonies c
           WHERE c."userId" = $1 AND NOT c."isAbandoned") AS "colonyId",
         ARRAY(SELECT r."techId" FROM research r
           WHERE r."userId" = $1 AND r.status = 'COMPLETED') AS "completedTechIds",
         EXISTS (SELECT 1 FROM colony_fields cf JOIN colonies c ON c.id = cf."colonyId"
           WHERE c."userId" = $1 AND NOT c."isAbandoned"
             AND cf."buildingId" IS NOT NULL AND cf."buildingId" <> ALL($2::int[])) AS "hasBuilding",
         -- Signatures fade after two days; what the player explored on the way stays.
         (EXISTS (SELECT 1 FROM flight_signatures s WHERE s."userId" = $1)
           OR EXISTS (SELECT 1 FROM exploration_states e WHERE e."userId" = $1
             AND e."discoverySource" IN ('FLIGHT', 'navicomputer', 'wormhole'))) AS "hasFlown",
         EXISTS (SELECT 1 FROM colony_fields cf JOIN colonies c ON c.id = cf."colonyId"
           WHERE c."userId" = $1 AND NOT c."isAbandoned"
             AND NOT cf."isBuilding" AND cf."buildingId" = ANY($3::int[])) AS "hasShipyard",
         EXISTS (SELECT 1 FROM spacecraft s WHERE s."userId" = $1 AND s.kind = 'SHIP'
           AND NOT EXISTS (SELECT 1 FROM ship_gifts g WHERE g."spacecraftId" = s.id)) AS "hasOwnShip"`,
      [
        userId,
        [...COLONY_BUILDING_ID_SETS.HEADQUARTERS],
        [...COLONY_BUILDING_ID_SETS.LEGACY_SHIPYARD],
      ],
    );
    if (!state?.enabled) return null;
    return buildFirstSteps(state, (techId) => this.gameData.getTech(techId)?.name);
  }
}
