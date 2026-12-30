jest.mock('../starmap/entities/space-location.entity', () => ({
  SpaceLocation: class SpaceLocation {},
}));
import { Faction } from '@swuniverse/shared';
import { ShipbuildingCoreService } from './shipbuilding-core.service';

describe('ShipbuildingCoreService', () => {
  const baseModuleId = 800000110;
  const specialModuleId = 800000262;
  const gameData = {
    isDesignFighter: jest.fn(() => false),
    getHangarShipDef: jest.fn(),
    getShipClassSlotRuleForShipClass: jest.fn(() => ({
      moduleSlots: { SPECIAL: 1 },
      slots: [
        { slotId: 'weapon', moduleCategory: 'ENERGY_WEAPON', label: 'Weapon' },
        { slotId: 'special', moduleCategory: 'SPECIAL', label: 'Special' },
      ],
    })),
    getFabricationItemByOutputCommodity: jest.fn((id: number) => {
      if (id === 800000374) return undefined;
      const moduleNumber = id === specialModuleId ? 2 : 1;
      return {
        queueType: 'MODULE',
        outputCommodityId: id,
        moduleType: `M${moduleNumber}`,
        shipyardType: moduleNumber === 2 ? 'SPECIAL' : 'ENERGY_WEAPON',
        moduleLevel: moduleNumber + 1,
        researchId: moduleNumber === 2 ? 42 : null,
        researchRequired: 'Special systems',
        shipyardModuleStats: { crew: moduleNumber },
      };
    }),
    getAllModules: jest.fn(() => [
      { name: 'M1', public: { reactorLoad: 60 } },
      { name: 'M2', public: { reactorLoad: 40 } },
    ]),
    isShipyardModuleAllowedForShipClass: jest.fn(() => true),
    getShipClassDefByKey: jest.fn(() => ({
      buildCosts: [{ commodityId: 800000374, amount: 4 }],
    })),
  };
  const unlocks = {
    hasTech: jest.fn(async () => true),
    hasResearchRequirement: jest.fn(async () => true),
  };
  const service = new ShipbuildingCoreService(
    gameData as never,
    unlocks as never,
    {} as never,
    {} as never,
  );
  const hull = {
    id: 3,
    key: 'CORVETTE',
    name: 'Corvette',
    category: 'CORVETTE',
    sizeClass: 2,
    crewMin: 2,
    crewMax: 4,
  } as never;

  beforeEach(() => jest.clearAllMocks());

  it('builds an explicitly crewless class with empty slots without inventing a pilot or modules', async () => {
    gameData.getShipClassSlotRuleForShipClass.mockReturnValueOnce({ moduleSlots: { SPECIAL: 0 }, slots: [] });
    gameData.getShipClassDefByKey.mockReturnValueOnce({ buildCosts: [] });
    gameData.getShipClassDefByKey.mockReturnValueOnce({ buildCosts: [] });
    const crewless = { ...(hull as object), crewMin: 0, crewMax: 0 } as never;
    await expect(service.prepare(7, crewless, [], null)).resolves.toMatchObject({
      crewRequired: 0, modules: [], moduleSelections: [], materialCosts: [],
    });
  });

  it('consumes base modules once per count of the hull size and special modules once, while the ship carries each once', async () => {
    const cruiser = { ...(hull as object), id: 4, key: 'CRUISER', category: 'CRUISER', sizeClass: 5, crewMax: 100 } as never;
    const destroyer = { ...(hull as object), id: 5, key: 'DESTROYER', category: 'DESTROYER', sizeClass: 4, crewMax: 100 } as never;
    const selections = [
      { slotId: 'weapon', commodityId: baseModuleId },
      { slotId: 'special', commodityId: specialModuleId },
    ];
    const big = await service.prepare(7, cruiser, selections, null);
    expect(big.moduleCommodityIds).toEqual([baseModuleId, baseModuleId, baseModuleId, baseModuleId, specialModuleId]);
    expect(big.moduleTypes).toEqual(['M1', 'M1', 'M1', 'M1', 'M2']);
    expect(big.moduleSelections).toEqual(selections);
    expect(big.modules).toHaveLength(2);
    const medium = await service.prepare(7, destroyer, selections, null);
    expect(medium.moduleCommodityIds).toEqual([baseModuleId, baseModuleId, specialModuleId]);
  });

  it('validates modules and calculates authoritative costs through a source-neutral seam', async () => {
    await expect(
      service.prepare(7, hull, [{ slotId: 'weapon', commodityId: baseModuleId }], null),
    ).resolves.toMatchObject({
      moduleSelections: [{ slotId: 'weapon', commodityId: baseModuleId }],
      moduleCommodityIds: [baseModuleId],
      moduleTypes: ['M1'],
      modules: [
        {
          slotId: 'weapon',
          commodityId: baseModuleId,
          moduleType: 'M1',
          category: 'ENERGY_WEAPON',
          level: 2,
        },
      ],
      materialCosts: [{ commodityId: 800000374, amount: 4 }],
      crewRequired: 2,
    });
  });

  it('takes the crew from the class and refuses a fit above the reactor output', async () => {
    const both = [
      { slotId: 'weapon', commodityId: baseModuleId },
      { slotId: 'special', commodityId: specialModuleId },
    ];
    await expect(service.prepare(7, hull, both, null)).resolves.toMatchObject({ crewRequired: 2 });
    // On a hull of size 1 the same level 2 weapon is one level above the ship: 63 + 40.
    await expect(service.prepare(7, { ...(hull as object), sizeClass: 1 } as never, both, null)).rejects.toThrow(
      'Reaktor überlastet: die Module brauchen 103 %, der Reaktor liefert 100 %',
    );
    await expect(service.prepare(7, { ...(hull as object), sizeClass: 1, category: 'STATION' } as never, both, null)).resolves.toBeTruthy();
  });

  it('does not charge the standard modules of the hull on top of the chosen ones', async () => {
    gameData.getShipClassDefByKey.mockReturnValueOnce({
      buildCosts: [
        { commodityId: baseModuleId, amount: 1 },
        { commodityId: 800000374, amount: 4 },
      ],
    });
    const build = await service.prepare(7, hull, [{ slotId: 'special', commodityId: specialModuleId }], null);
    expect(build.materialCosts).toEqual([{ commodityId: 800000374, amount: 4 }]);
    expect(build.moduleCommodityIds).toEqual([specialModuleId]);
  });

  it('refuses a fighter with an empty base slot, because its modules are its price', async () => {
    gameData.isDesignFighter.mockReturnValue(true);
    try {
      await expect(service.prepare(7, hull, [{ slotId: 'special', commodityId: specialModuleId }], null))
        .rejects.toThrow('Corvette braucht ein Modul in jedem Platz: Weapon ist leer');
      await expect(service.prepare(7, hull, [{ slotId: 'weapon', commodityId: baseModuleId }], null))
        .resolves.toMatchObject({ moduleSelections: [{ slotId: 'weapon', commodityId: baseModuleId }] });
    } finally {
      gameData.isDesignFighter.mockReturnValue(false);
    }
  });

  it('charges selected modules once when hull costs already contain their commodities', async () => {
    gameData.getShipClassDefByKey.mockReturnValueOnce({
      buildCosts: [
        { commodityId: baseModuleId, amount: 3 },
        { commodityId: 800000374, amount: 4 },
      ],
    });
    const build = await service.prepare(
      7,
      hull,
      [{ slotId: 'weapon', commodityId: baseModuleId }],
      null,
    );
    expect(build.materialCosts).toEqual([{ commodityId: 800000374, amount: 4 }]);
  });

  it('refuses to design a mass-produced fighter, even with its own fit', async () => {
    const massProduced = { ...gameData, isMassProduced: () => true };
    const core = Object.assign(Object.create(ShipbuildingCoreService.prototype), service, { gameData: massProduced });
    for (const selections of [[], [{ slotId: 'weapon', commodityId: baseModuleId }]])
      await expect(core.prepare(7, hull, selections, null)).rejects.toThrow('wird als fertiger Rumpf im Jäger-Hangar gebaut');
  });

  it('rejects customization of a fixed hangar design for both origins', async () => {
    gameData.getHangarShipDef.mockReturnValueOnce({
      defaultModuleCommodityIds: [baseModuleId],
    });
    await expect(
      service.prepare(7, hull, [{ slotId: 'special', commodityId: specialModuleId }], null),
    ).rejects.toThrow('feste Modulbelegung');
  });

  it('rejects two special modules assigned to the same physical slot', async () => {
    gameData.getShipClassSlotRuleForShipClass.mockReturnValueOnce({
      moduleSlots: { SPECIAL: 2 },
      slots: [
        { slotId: 'special-a', moduleCategory: 'SPECIAL', label: 'Special A' },
        { slotId: 'special-b', moduleCategory: 'SPECIAL', label: 'Special B' },
      ],
    });
    await expect(
      service.prepare(
        7,
        Object.assign({}, hull, { crewMax: 10 }) as never,
        [
          { slotId: 'special-a', commodityId: specialModuleId },
          { slotId: 'special-a', commodityId: specialModuleId },
        ],
        null,
      ),
    ).rejects.toThrow('Duplicate module selection');
  });

  it('enforces module research through the shared seam', async () => {
    unlocks.hasResearchRequirement.mockResolvedValueOnce(false);
    await expect(
      service.prepare(7, hull, [{ slotId: 'special', commodityId: specialModuleId }], null),
    ).rejects.toThrow('Forschung erforderlich');
  });

  // sc-AUD-30: the Gravitationswellenscanner is rebel-only in shipyard selection, not only in fabrication.
  it('reserves the Gravitationswellenscanner for the rebel faction in shipyard selection', async () => {
    const scanner = {
      queueType: 'MODULE',
      outputCommodityId: 800000262,
      moduleType: 'Gravitationswellenscanner',
      shipyardType: 'SPECIAL',
      moduleLevel: 1,
      researchId: null,
      researchRequired: 'Gravitationswellenscanner',
      shipyardModuleStats: { crew: 0 },
      faction: 'REBEL_ALLIANCE',
    };
    const scannerService = new ShipbuildingCoreService(
      { ...gameData, getFabricationItemByOutputCommodity: jest.fn(() => scanner) } as never,
      unlocks as never,
      {} as never,
      {} as never,
    );
    const selections = [{ slotId: 'special', commodityId: 800000262 }];

    await expect(scannerService.prepare(7, hull, selections, Faction.GALACTIC_EMPIRE)).rejects.toThrow(
      'Dieses Modul ist einer anderen Fraktion vorbehalten',
    );
    await expect(scannerService.prepare(7, hull, selections, Faction.REBEL_ALLIANCE)).resolves.toBeDefined();
  });
});
