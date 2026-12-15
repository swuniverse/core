import { loadRealGameData } from '../game-data/testing/real-game-data';
import { GameDataService } from '../game-data/game-data.service';
import {
  RETIRED_FRIGATE_RESEARCH_IDS,
  ResearchRetirementService,
} from './research-retirement.service';
import { ResearchService } from './research.service';

describe('ResearchRetirementService', () => {
  it('never retires research the game data shows', async () => {
    const [visibleId, hiddenId] = RETIRED_FRIGATE_RESEARCH_IDS;
    const research = {
      retireResearch: jest.fn().mockResolvedValue(0),
      cancelAwardLockedResearch: jest.fn().mockResolvedValue(0),
    };
    const gameData = {
      getTech: (id: number) =>
        id === visibleId ? { id } : id === hiddenId ? { id, hidden: true } : undefined,
    };
    await new ResearchRetirementService(
      research as unknown as ResearchService,
      gameData as unknown as GameDataService,
    ).onApplicationBootstrap();

    const retired: number[] = research.retireResearch.mock.calls[0][0];
    expect(retired).not.toContain(visibleId);
    expect(retired).toContain(hiddenId);
  });

  it('lists only research that is hidden or gone in the real game data', async () => {
    const gameData = loadRealGameData();
    expect(gameData.getTechTree().length).toBeGreaterThan(0);
    const visible = RETIRED_FRIGATE_RESEARCH_IDS.filter((id) => {
      const tech = gameData.getTech(id);
      return tech !== undefined && !tech.hidden;
    });
    expect(visible).toEqual([]);
  });
});
