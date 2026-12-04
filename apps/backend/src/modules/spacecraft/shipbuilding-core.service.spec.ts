jest.mock('../starmap/entities/space-location.entity', () => ({
  SpaceLocation: class SpaceLocation {},
}));
import { BadRequestException } from '@nestjs/common';
import { Faction } from '@swuniverse/shared';
import { ShipbuildingCoreService } from './shipbuilding-core.service';

describe('ShipbuildingCoreService', () => {
  const gameData = {
    isDesignFighter: jest.fn(() => false),
    getHangarShipDef: jest.fn(),
    getShipClassSlotRuleForShipClass: jest.fn(),
    getShipClassSlotRule: jest.fn(() => ({
      moduleSlots: { SPECIAL: 1 },
      slots: [
        { slotId: 'weapon', moduleCategory: 'ENERGY_WEAPON', label: 'Weapon' },
        { slotId: 'special', moduleCategory: 'SPECIAL', label: 'Special' },
      ],
    })),
    getFabricationItemByOutputCommodity: jest.fn((id: number) => ({
      queueType: 'MODULE',
      outputCommodityId: id,
      moduleType: `M${id}`,
      shipyardType: id === 2 ? 'SPECIAL' : 'ENERGY_WEAPON',
      moduleLevel: id + 1,
      researchId: id === 2 ? 42 : null,
      researchRequired: 'Special systems',
      shipyardModuleStats: { crew: id },
    })),
    isShipyardModuleAllowedForShipClass: jest.fn(() => true),
    getShipClassDefByKey: jest.fn(() => ({
      buildCosts: [{ commodityId: 7, amount: 4 }],
    })),
  };
  const unlocks = { hasTech: jest.fn(async () => true) };
  const service = new ShipbuildingCoreService(
    gameData as never,
    unlocks as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const hull = {
    id: 3,
    key: 'CORVETTE',
    name: 'Corvette',
    category: 'CORVETTE',
    crewMin: 2,
    crewMax: 4,
  } as never;

  beforeEach(() => jest.clearAllMocks());

  it('consumes base modules once per count of the hull size and special modules once, while the ship carries each once', async () => {
    const cruiser = { ...(hull as object), id: 4, key: 'CRUISER', category: 'CRUISER', sizeClass: 5, crewMax: 100 } as never;
    const destroyer = { ...(hull as object), id: 5, key: 'DESTROYER', category: 'DESTROYER', sizeClass: 4, crewMax: 100 } as never;
    const selections = [
      { slotId: 'weapon', commodityId: 1 },
      { slotId: 'special', commodityId: 2 },
    ];
    const big = await service.prepare(7, cruiser, selections, null);
    expect(big.moduleCommodityIds).toEqual([1, 1, 1, 1, 2]);
    expect(big.moduleTypes).toEqual(['M1', 'M1', 'M1', 'M1', 'M2']);
    expect(big.moduleSelections).toEqual(selections);
    expect(big.modules).toHaveLength(2);
    const medium = await service.prepare(7, destroyer, selections, null);
    expect(medium.moduleCommodityIds).toEqual([1, 1, 2]);
  });

  it('validates modules and calculates authoritative costs through a source-neutral seam', async () => {
    await expect(
      service.prepare(7, hull, [{ slotId: 'weapon', commodityId: 1 }], null),
    ).resolves.toMatchObject({
      moduleSelections: [{ slotId: 'weapon', commodityId: 1 }],
      moduleCommodityIds: [1],
      moduleTypes: ['M1'],
      modules: [
        {
          slotId: 'weapon',
          commodityId: 1,
          moduleType: 'M1',
          category: 'ENERGY_WEAPON',
          level: 2,
        },
      ],
      materialCosts: [{ commodityId: 7, amount: 4 }],
      crewRequired: 3,
    });
  });

  it('charges selected modules once when hull costs already contain their commodities', async () => {
    gameData.getShipClassDefByKey.mockReturnValueOnce({
      buildCosts: [
        { commodityId: 1, amount: 3 },
        { commodityId: 7, amount: 4 },
      ],
    });
    const build = await service.prepare(
      7,
      hull,
      [{ slotId: 'weapon', commodityId: 1 }],
      null,
    );
    expect(build.materialCosts).toEqual([{ commodityId: 7, amount: 4 }]);
  });

  it('rejects customization of a fixed hangar design for both origins', async () => {
    gameData.getHangarShipDef.mockReturnValueOnce({
      defaultModuleCommodityIds: [1],
    });
    await expect(
      service.prepare(7, hull, [{ slotId: 'special', commodityId: 2 }], null),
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
          { slotId: 'special-a', commodityId: 2 },
          { slotId: 'special-a', commodityId: 2 },
        ],
        null,
      ),
    ).rejects.toThrow('Duplicate module selection');
  });

  it('enforces module research through the shared seam', async () => {
    unlocks.hasTech.mockResolvedValueOnce(false);
    await expect(
      service.prepare(7, hull, [{ slotId: 'special', commodityId: 2 }], null),
    ).rejects.toThrow('Forschung erforderlich');
  });

  it('enforces crew and special-module rules for every source adapter', async () => {
    await expect(
      service.prepare(
        7,
        hull,
        [
          { slotId: 'weapon', commodityId: 1 },
          { slotId: 'special', commodityId: 2 },
        ],
        null,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  // sc-AUD-30: the Gravitationswellenscanner is rebel-only in shipyard selection, not only in fabrication.
  it('reserves the Gravitationswellenscanner for the rebel faction in shipyard selection', async () => {
    const scanner = {
      queueType: 'MODULE',
      outputCommodityId: 19003,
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
      {} as never,
    );
    const selections = [{ slotId: 'special', commodityId: 19003 }];

    await expect(scannerService.prepare(7, hull, selections, Faction.GALACTIC_EMPIRE)).rejects.toThrow(
      'Dieses Modul ist einer anderen Fraktion vorbehalten',
    );
    await expect(scannerService.prepare(7, hull, selections, Faction.REBEL_ALLIANCE)).resolves.toBeDefined();
  });
});
