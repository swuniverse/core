import { calculateShipCrewRequired, computerAutomationCrew } from './ship-crew-required';

describe('crew with the computer as automation', () => {
  const items: Record<number, { moduleType: string; shipyardType: string; moduleLevel: number; shipyardModuleStats: { crew: number } }> = {
    // The crew in the data grows with the level; it must not leak into the result.
    1: { moduleType: 'Astromechdroide', shipyardType: 'COMPUTER', moduleLevel: 1, shipyardModuleStats: { crew: 0 } },
    2: { moduleType: 'Astromechdroide', shipyardType: 'COMPUTER', moduleLevel: 2, shipyardModuleStats: { crew: 1 } },
    3: { moduleType: 'Astromechdroide', shipyardType: 'COMPUTER', moduleLevel: 3, shipyardModuleStats: { crew: 2 } },
  };
  const gameData = {
    isDesignFighter: () => false,
    getFabricationItemByOutputCommodity: (id: number) => items[id],
    getAllFabricationItems: () => Object.values(items),
    getShipClassDefByKey: () => ({ baseModuleCrew: 1 }),
  } as never;
  const hull = { key: 'X', category: 'CORVETTE', crewMin: 6, sizeClass: 2, buildMode: 'MODULE' } as never;

  it('needs 2 crew more per level below the standard computer and 2 less per level above', () => {
    expect(computerAutomationCrew(2, 2)).toBe(0);
    expect(calculateShipCrewRequired(gameData, hull, [2])).toBe(6);
    expect(calculateShipCrewRequired(gameData, hull, [1])).toBe(8);
    expect(calculateShipCrewRequired(gameData, hull, [3])).toBe(4);
  });

  it('gives a wreck its class crew, whatever the modules ask for', () => {
    expect(calculateShipCrewRequired(gameData, { ...(hull as object), buildMode: 'WRECK', crewMin: 100 } as never, [1, 2, 3])).toBe(100);
  });

  it('never drops below one crew member', () => {
    expect(calculateShipCrewRequired(gameData, { ...(hull as object), crewMin: 1 } as never, [3])).toBe(1);
  });

  it('preserves an explicitly crewless class with an empty fit and with automation', () => {
    const crewless = { ...(hull as object), crewMin: 0 } as never;
    expect(calculateShipCrewRequired(gameData, crewless, [])).toBe(0);
    expect(calculateShipCrewRequired(gameData, crewless, [3])).toBe(0);
  });
});
