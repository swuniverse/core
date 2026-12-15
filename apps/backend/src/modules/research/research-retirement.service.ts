import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { GatedBootstrap } from '../deployment/gated-bootstrap.decorator';
import { GameDataService } from '../game-data/game-data.service';
import { ResearchService } from './research.service';

/**
 * Research nobody may hold: anyone who already holds it loses it again. The
 * Jägerwerft is obsolete (fighters are built in the hangar of an airfield); the
 * rest are hidden frigate variants and ids that no longer exist in the tech tree.
 * Frigates themselves are released again and must not be listed here.
 */
export const RETIRED_FRIGATE_RESEARCH_IDS: readonly number[] = [
  275101, 275103, 451111, 421101, 421111, 422101, 422111,
  421103, 421113, 422103, 422113,
  // Fighter line-up: LAAT and the later-pick variants are gone.
  414901, 414911, 414011, 411111, 412111, 411113, 412113,
];

@Injectable()
export class ResearchRetirementService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ResearchRetirementService.name);

  constructor(
    private readonly research: ResearchService,
    private readonly gameData: GameDataService,
  ) {}

  @GatedBootstrap()
  async onApplicationBootstrap(): Promise<void> {
    try {
      // game-data may release a tech again; never take visible research away.
      const visible = RETIRED_FRIGATE_RESEARCH_IDS.filter((id) => {
        const tech = this.gameData.getTech(id);
        return tech !== undefined && !tech.hidden;
      });
      if (visible.length > 0) {
        this.logger.warn(`Not retiring visible research ${visible.join(', ')}`);
      }
      const retired = await this.research.retireResearch(
        RETIRED_FRIGATE_RESEARCH_IDS.filter((id) => !visible.includes(id)),
      );
      if (retired > 0) {
        this.logger.log(`Retired ${retired} frigate research entries`);
      }
      const cancelled = await this.research.cancelAwardLockedResearch();
      if (cancelled > 0) {
        this.logger.log(`Cancelled ${cancelled} award-locked research entries`);
      }
    } catch (error) {
      this.logger.error(
        `Research retirement failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
