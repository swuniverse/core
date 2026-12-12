import path from 'node:path';
import { GameDataService } from './game-data.service';

process.env.GAME_DATA_PATH = path.resolve(
  process.cwd(),
  process.cwd().endsWith('apps/backend')
    ? '../../game-data/data'
    : 'game-data/data',
);

describe('GameDataService research validation', () => {
  it('rejects technology data without an explicit faction', () => {
    const service = new GameDataService();
    const loadYaml = jest.spyOn(service as any, 'loadYaml');
    loadYaml
      .mockReturnValueOnce({ technologies: [{ id: 10, dependencies: [] }] })
      .mockReturnValueOnce({ technologies: [] });

    expect(() => (service as any).loadTechTree()).toThrow(
      'Technology 10 in research/rebels.yaml has invalid or missing faction',
    );
  });
});

describe('GameDataService research ship rewards', () => {
  let service: GameDataService;
  let slotIds: string[];

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
    const shipClass = service.getShipClassDefByKey('REBEL_FIGHTER_Y_WING')!;
    slotIds = service
      .getShipClassSlotRuleForShipClass(shipClass)!
      .slots.map((slot) => slot.slotId);
  });

  const loadWith = (shipReward?: unknown) => {
    const loadYaml = jest.spyOn(service as any, 'loadYaml');
    loadYaml
      .mockReturnValueOnce({
        technologies: [
          {
            id: 10,
            faction: 'REBEL_ALLIANCE',
            dependencies: [],
            ...(shipReward === undefined ? {} : { shipReward }),
          },
        ],
      })
      .mockReturnValueOnce({ technologies: [] });
    (service as any).loadTechTree();
    loadYaml.mockRestore();
    return service.getTechTree();
  };

  const completeReward = () => ({
    faction: 'REBEL_ALLIANCE',
    techId: 10,
    shipClassKey: 'REBEL_FIGHTER_Y_WING',
    moduleSelections: slotIds.map((slotId) => ({ slotId, commodityId: 10501 })),
  });

  it('keeps a complete reward on the technology', () => {
    expect(loadWith(completeReward())[0].shipReward?.shipClassKey).toBe(
      'REBEL_FIGHTER_Y_WING',
    );
  });

  it('treats a missing mapping as no reward', () => {
    expect(loadWith()[0].shipReward).toBeUndefined();
  });

  it.each([
    ['shipClassKey', { shipClassKey: undefined }],
    ['unknown ship class', { shipClassKey: 'NOPE' }],
    ['moduleSelections', { moduleSelections: [] }],
    ['faction mismatch', { faction: 'GALACTIC_EMPIRE' }],
    ['techId mismatch', { techId: 11 }],
  ])('rejects an incomplete reward (%s)', (_label, override) => {
    expect(() => loadWith({ ...completeReward(), ...override })).toThrow(
      'has an incomplete ship reward',
    );
  });

  it('rejects a reward that leaves a slot unconfigured', () => {
    const reward = completeReward();
    reward.moduleSelections.shift();
    expect(() => loadWith(reward)).toThrow('has no module');
  });

  it('grants the STU stations award with Raumkonstrukt (sc-AUD-28)', () => {
    const productive = new GameDataService();
    productive.onModuleInit();
    const awarded = productive
      .getTechTree()
      .filter((tech) => tech.awardKey === 'RESEARCH_STATIONS')
      .map((tech) => [tech.id, tech.faction, tech.name]);
    expect(awarded).toEqual([
      [12001201, 'REBEL_ALLIANCE', 'Raumkonstrukt'],
      [12001203, 'GALACTIC_EMPIRE', 'Raumkonstrukt'],
    ]);
  });

  it('maps the free research ships of both factions', () => {
    const productive = new GameDataService();
    productive.onModuleInit();
    const rewards = productive
      .getTechTree()
      .filter((tech) => tech.shipReward)
      .map((tech) => [tech.id, tech.shipReward!.shipClassKey]);
    expect(rewards).toEqual(
      expect.arrayContaining([
        [254101, 'SALVAGE_SHUTTLE_SHEATHIPEDE'],
        [253101, 'SALVAGE_FREIGHTER_MAXILLIPEDE'],
        [251101, 'REBEL_CORVETTE_BRAHATOK'],
        [254103, 'SALVAGE_SHUTTLE_SHEATHIPEDE'],
        [253103, 'SALVAGE_FREIGHTER_MAXILLIPEDE'],
        [251103, 'EMPIRE_CORVETTE_LISTENER'],
      ]),
    );
    expect(rewards).toHaveLength(6);
  });
});

const FUNCTIONS = {
  COLONY_CENTRAL: 1,
  ENERGY_PHALANX: 26,
  PARTICLE_PHALANX: 27,
  ANTI_PARTICLE: 28,
  AIRFIELD: 4,
  FIGHTER_SHIPYARD: 5,
  REPAIR_STATION: 22,
  WAREHOUSE: 23,
  TORPEDO_FAB: 9,
  MODULEFAB_TYPE1_LVL1: 10,
  MODULEFAB_TYPE2_LVL1: 13,
  MODULEFAB_TYPE3_LVL1: 16,
  ACADEMY: 20,
};

describe('GameDataService commodity semantics', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('derives STU transfer, trade, and storage semantics', () => {
    expect(service.getCommodity(2)).toMatchObject({
      sort: 2,
      type: 1,
      visible: true,
      npcCommodity: false,
      bound: false,
      isBeamable: true,
      isTradeable: true,
      isSaveable: true,
      isEffect: false,
      isDeposit: false,
    });
    expect(service.getCommodity(1)).toMatchObject({
      isBeamable: true,
      isTradeable: false,
    });
    expect(service.getCommodity(60)).toMatchObject({
      bound: true,
      isBeamable: true,
    });
    expect(service.getCommodity(1001)).toMatchObject({
      visible: false,
      isBeamable: false,
      isTradeable: false,
      isSaveable: false,
      isEffect: true,
    });
    expect(service.getCommodity(1505)).toMatchObject({
      isDeposit: true,
    });
  });

  it('removes obsolete research lab capacity consumers from research centers', () => {
    for (const building of service.getAllBuildings()) {
      const producesResearchPoints = building.production.some(
        (entry) => entry.commodityId >= 1701 && entry.commodityId <= 1722,
      );
      if (!producesResearchPoints) continue;

      expect(building.production).not.toContainEqual(
        expect.objectContaining({
          commodityId: 1700,
          amount: expect.any(Number),
        }),
      );
    }
  });
});

describe('GameDataService colony class deposits', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('exposes colony-class deposit definitions and growth rate', () => {
    // STU: only asteroid classes have deposits, and no base production.
    expect(service.getColonyClassDeposits(201)).toEqual([]);
    expect(service.getColonyClassDeposits(701)).toContainEqual({
      commodityId: 1508,
      minAmount: 84,
      maxAmount: 167,
    });
    expect(service.getColonyClass(701)?.baseProduction).toEqual([]);
    expect(service.getColonyClass(201)).toMatchObject({
      bevGrowthRate: 100,
    });
  });
});

describe('GameDataService terraforming', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads curated STU-like terraforming options', () => {
    expect(service.getTerraforming(111101)).toMatchObject({
      fromFieldType: '111',
      toFieldType: '101',
      energyCost: 25,
    });
    expect(
      service.getTerraformingForFieldType(111).map((option) => option.id),
    ).toContain('111101');
  });
});

describe('GameDataService building upgrades', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads curated STU-like building upgrades', () => {
    expect(service.getBuildingUpgradesForBuilding(11010100)).toContainEqual(
      expect.objectContaining({
        fromBuildingId: 11010100,
        toBuildingId: 11010103,
      }),
    );
    expect(service.getBuildingUpgrade(1101010003)).toMatchObject({
      energyCost: 32,
      costs: [{ commodityId: 2, amount: 30 }],
    });
  });

  it('offers the STU research-centre chain with energy-only downgrades', () => {
    const fromLevel2 = service.getBuildingUpgradesForBuilding(73010100);
    expect(fromLevel2).toContainEqual(
      expect.objectContaining({ toBuildingId: 74010100 }),
    );
    expect(fromLevel2).toContainEqual(
      expect.objectContaining({
        toBuildingId: 72010100,
        downgrade: true,
        costs: [],
        energyCost: 72,
      }),
    );
    expect(service.getBuildingUpgradesForBuilding(74010100)).toContainEqual(
      expect.objectContaining({ toBuildingId: 75210100 }),
    );
  });
});

describe('GameDataService social effects', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads curated social effect mappings', () => {
    expect(service.getSocialEffects()).toMatchObject({
      lifeStandardCommodityId: 1300,
      fallback: {
        primaryEffectCommodityId: 1001,
        secondaryEffectCommodityId: 1601,
      },
    });
    expect(service.getCommodity(1300)).toBeDefined();
    expect(service.getCommodity(1001)).toBeDefined();
    expect(service.getCommodity(1601)).toBeDefined();
  });
});

describe('GameDataService torpedo types', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads all torpedo specialization paths', () => {
    expect(
      service
        .getAllTorpedoTypes()
        .map((torpedo) => [torpedo.id, torpedo.damageType]),
    ).toEqual([
      [81, 'PROTON'],
      [82, 'PROTON'],
      [83, 'PROTON'],
      [84, 'QUANTUM'],
      [85, 'HEAVY_QUANTUM'],
      [86, 'PLASMA'],
      [87, 'HEAVY_PLASMA'],
    ]);
    expect(service.getTorpedoTypeByCommodity(86)).toMatchObject({
      id: 86,
      name: 'Plasmatorpedo',
      damageType: 'PLASMA',
      shieldDamageFactor: 140,
    });
  });

  it('references existing commodities and fabrication outputs', () => {
    for (const torpedo of service.getAllTorpedoTypes()) {
      expect(service.getCommodity(torpedo.commodityId)).toBeDefined();
      expect(torpedo.baseDamage).toBeGreaterThan(0);
      expect(torpedo.hitFactor).toBeGreaterThan(0);
      expect(torpedo.productionAmount).toBeGreaterThan(0);
      expect(
        service
          .getAllFabricationItems()
          .some((item) => item.outputCommodityId === torpedo.commodityId),
      ).toBe(true);
    }
  });
});

describe('GameDataService fabrication items', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads the complete repair component catalog with STU costs', () => {
    expect(service.getFabricationItem('component.repair.spare-part')).toMatchObject({
      queueType: 'MODULE',
      displayName: 'Instandhaltungsset',
      outputCommodityId: 10001,
      energyCost: 2,
      researchId: null,
      buildingFunctionIds: [29],
      costs: [
        { commodityId: 2, amount: 5 },
        { commodityId: 4, amount: 4 },
        { commodityId: 20, amount: 3 },
        { commodityId: 21, amount: 2 },
        { commodityId: 7, amount: 1 },
      ],
    });
    expect(
      service.getFabricationItem('component.repair.system-component'),
    ).toMatchObject({
      queueType: 'MODULE',
      displayName: 'Schiffssystem-Baugruppe',
      outputCommodityId: 10002,
      energyCost: 3,
      researchId: null,
      buildingFunctionIds: [30],
      costs: [
        { commodityId: 31, amount: 1 },
        { commodityId: 33, amount: 1 },
        { commodityId: 34, amount: 1 },
        { commodityId: 35, amount: 1 },
        { commodityId: 36, amount: 1 },
        { commodityId: 29, amount: 1 },
        { commodityId: 4, amount: 1 },
      ],
    });
  });

  it('loads representative module and torpedo fabrication items', () => {
    expect(service.getFabricationItem('torpedo.micro-proton')).toMatchObject({
      queueType: 'TORPEDO',
      outputCommodityId: 81,
      buildingFunctionIds: [FUNCTIONS.TORPEDO_FAB],
    });
    expect(
      service.getFabricationItem('module.weapon.turbolaser-k1'),
    ).toMatchObject({
      queueType: 'MODULE',
      outputCommodityId: 10701,
      moduleType: 'Leichter Turbolaser',
      moduleCategory: 'WEAPONS',
      moduleLevel: 1,
      buildingFunctionIds: [FUNCTIONS.MODULEFAB_TYPE1_LVL1],
    });
    expect(service.getFabricationItem('utility.probe-buoy')).toMatchObject({
      queueType: 'MODULE',
      outputCommodityId: 88,
      researchId: 500400,
      buildingFunctionIds: [FUNCTIONS.MODULEFAB_TYPE1_LVL1],
    });
    expect(service.getAllFabricationItems().length).toBeGreaterThanOrEqual(7);
  });

  it('loads the reduced three-tier shield catalog', () => {
    const shieldItems = service
      .getAllFabricationItems()
      .filter(
        (item) =>
          item.queueType === 'MODULE' && item.shipyardType === 'SHIELDS',
      );

    expect(
      shieldItems.map((item) => item.outputCommodityId).sort((a, b) => a - b),
    ).toEqual([
      10201, 10202, 10203, 10204, 10205, 10206, 10211, 10212, 10213, 10214,
      10215, 10216, 10221, 10222, 10223, 10224, 10225, 10226,
    ]);
    expect(
      [...new Set(shieldItems.map((item) => item.moduleType))].sort(),
    ).toEqual([
      'Militär-Deflektorschild',
      'Standard-Deflektorschild',
      'Verstärkter Deflektorschild',
    ]);
    expect(
      shieldItems.some((item) => /Polarschild/.test(item.displayName)),
    ).toBe(false);
    expect(
      shieldItems.every((item) =>
        /^(Standard-Deflektorschild|Verstärkter Deflektorschild|Militär-Deflektorschild) \(Klasse [1-6]\)$/.test(
          item.displayName,
        ),
      ),
    ).toBe(true);
    expect(service.getFabricationItemByOutputCommodity(10221)?.moduleType).toBe(
      'Militär-Deflektorschild',
    );
    expect(service.getFabricationItemByOutputCommodity(10211)?.moduleType).toBe(
      'Verstärkter Deflektorschild',
    );
  });

  it('loads the six-family hull armor catalog', () => {
    const hullItems = service
      .getAllFabricationItems()
      .filter(
        (item) => item.queueType === 'MODULE' && item.shipyardType === 'HULL',
      );

    expect(
      hullItems.map((item) => item.outputCommodityId).sort((a, b) => a - b),
    ).toEqual([
      10101, 10102, 10103, 10104, 10105, 10106, 10111, 10112, 10113, 10114,
      10115, 10116, 10121, 10122, 10123, 10124, 10125, 10126, 11101, 11102,
      11103, 11104, 11105, 11106, 11111, 11112, 11113, 11114, 11115, 11116,
      11121, 11122, 11123, 11124, 11125, 11126,
    ]);
    expect(
      [...new Set(hullItems.map((item) => item.moduleType))].sort(),
    ).toEqual([
      'Ablative Beskar-Panzerung',
      'Ablative Durastahl-Panzerung',
      'Ablative Matrix-Panzerung',
      'Beskar-Panzerung',
      'Durastahl-Panzerung',
      'Matrix-Panzerung',
    ]);
    expect(
      service
        .getAllModules()
        .find((module) => module.name === 'Ablative Durastahl-Panzerung')
        ?.secret.projectileResistances,
    ).toMatchObject({ QUANTUM: 30, HEAVY_QUANTUM: 25 });
  });

  it('maps heavy energy weapons and torpedo launchers to runtime module types', () => {
    for (const commodityId of [
      11701, 11702, 11703, 11704, 11705, 11706, 11731, 11732, 11733, 11734,
      11735, 11736,
    ]) {
      expect(
        service.getFabricationItemByOutputCommodity(commodityId)?.moduleType,
      ).toBe('Schwerer Turbolaser');
    }
    for (const commodityId of [10801, 10802, 10803, 10804, 10805, 10806]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Protonentorpedo-Werfer');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [10831, 10832, 10833, 10834, 10835, 10836]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Imperiale Torpedorampe');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [11801, 11802, 11803, 11804, 11805, 11806]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Mehrfach-Torpedorampe');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [
      10701, 10702, 10703, 10704, 10705, 10706, 10731, 10732, 10733, 10734,
      10735, 10736, 11701, 11702, 11703, 11704, 11705, 11706, 11731, 11732,
      11733, 11734, 11735, 11736,
    ]) {
      expect(
        service.getFabricationItemByOutputCommodity(commodityId)?.shipyardType,
      ).toBe('ENERGY_WEAPON');
    }
    expect(
      service
        .getAllModules()
        .find((module) => module.name === 'Mehrfach-Torpedorampe')?.secret
        .projectileDamageMultiplier,
    ).toBe(1.5);
  });

  it('loads faction weapon family names from their output commodities', () => {
    const families = [
      {
        faction: 'REBEL_ALLIANCE',
        commodityIds: [10701, 10702, 10703, 10704, 10705, 10706],
        name: 'Blasterkanone',
      },
      {
        faction: 'REBEL_ALLIANCE',
        commodityIds: [11701, 11702, 11703, 11704, 11705, 11706],
        name: 'Schwere Blasterkanone',
      },
      {
        faction: 'GALACTIC_EMPIRE',
        commodityIds: [10731, 10732, 10733, 10734, 10735, 10736],
        name: 'Turbolaser',
      },
      {
        faction: 'GALACTIC_EMPIRE',
        commodityIds: [11731, 11732, 11733, 11734, 11735, 11736],
        name: 'Schwerer Turbolaser',
      },
    ];

    for (const { faction, commodityIds, name } of families) {
      for (const commodityId of commodityIds) {
        const item = service.getFabricationItemByOutputCommodity(commodityId);
        expect(item).toMatchObject({
          faction,
          displayName: `${name} (Klasse ${commodityId % 10})`,
        });
        expect(item?.displayName).toBe(service.getCommodity(commodityId)?.name);
      }
    }
  });

  it('gates special module fabrication by research and compatible hulls', () => {
    const specialModules = [
      ['module.special.crewtransport-modul', 60500],
      ['module.special.astrometrie-labor', 60600],
      ['module.special.hyperraumfeldscanner', 60700],
      ['module.special.gravitationswellenscanner', 60400],
      ['module.special.matrixsensoren', 60800],
      ['module.special.torpedotransportmodul', 60900],
      ['module.special.shuttlerampe', 61000],
    ] as const;

    for (const [itemKey, researchId] of specialModules) {
      expect(service.getFabricationItem(itemKey)).toMatchObject({
        queueType: 'MODULE',
        shipyardType: 'SPECIAL',
        researchId,
      });
    }

    // The Astrometrie-Labor is reserved for the scout corvettes.
    expect(
      service.isShipyardModuleAllowedForShipClass(
        service.getFabricationItem('module.special.astrometrie-labor')!,
        { key: 'REBEL_CORVETTE_BRAHATOK', category: 'CORVETTE' },
      ),
    ).toBe(true);
    expect(
      service.isShipyardModuleAllowedForShipClass(
        service.getFabricationItem('module.special.astrometrie-labor')!,
        { key: 'REBEL_CORVETTE_DEFENDER', category: 'CORVETTE' },
      ),
    ).toBe(false);
    // Every other special module fits corvettes like any other hull (only modules that list classes are reserved).
    expect(
      service.isShipyardModuleAllowedForShipClass(
        service.getFabricationItem('module.special.matrixsensoren')!,
        { key: 'REBEL_CORVETTE_BRAHATOK', category: 'CORVETTE' },
      ),
    ).toBe(true);
  });

  it('reserves the cloaking field generator for the Galactic Empire', () => {
    expect(
      service.getFabricationItem('module.special.tarnvorrichtung'),
    ).toMatchObject({
      queueType: 'MODULE',
      shipyardType: 'SPECIAL',
      moduleType: 'Tarnvorrichtung',
      researchId: 60100,
      faction: 'GALACTIC_EMPIRE',
    });
  });

  it('keeps fabrication catalog references, names and classifications consistent', () => {
    for (const item of service.getAllFabricationItems()) {
      const outputCommodity = service.getCommodity(item.outputCommodityId);

      expect(outputCommodity).toBeDefined();
      expect(item.displayName).toBe(outputCommodity?.name);
      expect(item.costs.length).toBeGreaterThan(0);
      for (const cost of item.costs) {
        expect(service.getCommodity(cost.commodityId)).toBeDefined();
        expect(cost.amount).toBeGreaterThan(0);
      }
      for (const functionId of item.buildingFunctionIds) {
        expect(service.getBuildingFunction(functionId)).toBeDefined();
      }
      if (item.queueType === 'MODULE' && item.moduleType) {
        expect(item.shipyardType).toBeDefined();
        expect(item.shipyardGroup).toBeDefined();
        expect(
          service
            .getAllModules()
            .some((module) => module.name === item.moduleType),
        ).toBe(true);
      }
      expect(
        service.getFabricationItemByOutputCommodity(item.outputCommodityId),
      ).toEqual(item);
      if (item.queueType === 'TORPEDO') {
        expect(item.displayName).toBe(
          service.getTorpedoTypeByCommodity(item.outputCommodityId)?.name,
        );
      }
    }

    const lightProton = service.getFabricationItem('torpedo.light-proton');
    expect(lightProton).toMatchObject({
      itemKey: 'torpedo.light-proton',
      displayName: 'Leichter Protonentorpedo',
    });
    expect(lightProton?.buildingFunctionIds).toEqual([FUNCTIONS.TORPEDO_FAB]);
  });
});

describe('GameDataService hangar ship definitions', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads current airfield hangar definitions', () => {
    expect(service.getHangarShipDef('REBEL_SHUTTLE_U_WING')).toMatchObject({
      hangarCommodityId: 21491,
      airfieldFunctionId: FUNCTIONS.AIRFIELD,
      startEnergyCost: 150,
      buildEnergyCost: 90,
      defaultModuleCommodityIds: [
        10101, 10201, 10301, 10401, 10501, 10601, 11901, 10901, 10701, 10801,
      ],
    });
    expect(service.getHangarShipDefByCommodity(21401)).toMatchObject({
      shipClassKey: 'REBEL_FIGHTER_B_WING',
    });
    expect(service.getHangarShipDefByCommodity(21205)).toMatchObject({
      shipClassKey: 'EMPIRE_FIGHTER_TIE_SA',
    });
    expect(service.getHangarShipDef('REBEL_SHUTTLE_LAAT')).toBeUndefined();
    // Buildable hangar hulls plus the salvage-only wrecks and supply cruisers.
    expect(service.getAllHangarShipDefs()).toHaveLength(33);

    expect(service.getHangarShipDef('REBEL_FIGHTER_X_WING')).toMatchObject({
      hangarCommodityId: 21201,
      defaultModuleCommodityIds: [
        10101, 10201, 10301, 10401, 10501, 10601, 11901, 10901, 11701, 10801,
      ],
    });
  });

  it('loads STU hangar buildplans for colonizers, freighters and workbees', () => {
    expect(service.getHangarShipDef('REBEL_COLONIZER_ICARUS')).toMatchObject({
      startEnergyCost: 20,
      startCosts: [{ commodityId: 5, amount: 20 }],
      crewRequired: 0,
      defaultModuleCommodityIds: [
        10101, 10201, 10301, 10401, 10501, 10601, 10901,
      ],
    });
    expect(service.hasFullyLoadedStart(1501)).toBe(true);
    expect(service.hasFullyLoadedStart(1503)).toBe(true);
    expect(service.hasFullyLoadedStart(6701)).toBe(false);
    expect(service.getHangarShipDef('REBEL_FREIGHTER_HAWK')).toMatchObject({
      startEnergyCost: 20,
      crewRequired: 1,
      defaultModuleCommodityIds: [
        10101, 10201, 10301, 10401, 10501, 10601, 11901, 10901, 10701,
      ],
    });
    expect(service.getHangarShipDef('REBEL_WORKBEE_DROID')).toMatchObject({
      startEnergyCost: 10,
      defaultModuleCommodityIds: [10101, 10301, 11901, 10601],
    });
  });

  it('references existing commodities and the airfield function', () => {
    for (const def of service.getAllHangarShipDefs()) {
      expect(service.getCommodity(def.hangarCommodityId)).toBeDefined();
      expect(service.getBuildingFunction(def.airfieldFunctionId)).toBeDefined();
      expect(def.airfieldFunctionId).toBe(FUNCTIONS.AIRFIELD);
      expect(def.startEnergyCost).toBeGreaterThanOrEqual(0);
      expect(def.buildEnergyCost).toBeGreaterThanOrEqual(0);
      for (const cost of def.buildCosts) {
        expect(service.getCommodity(cost.commodityId)).toBeDefined();
        expect(cost.amount).toBeGreaterThan(0);
      }
    }
  });

  it('uses the hangar display name for every hull commodity', () => {
    for (const def of service.getAllHangarShipDefs()) {
      expect(service.getCommodity(def.hangarCommodityId)?.name).toBe(
        def.displayName,
      );
    }
  });
});

describe('GameDataService ship class slot rules', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('loads shipyard compatibility and module slot rules', () => {
    expect(service.getShipClassSlotRule('CORVETTE')).toMatchObject({
      category: 'CORVETTE',
      allowedBuildingFunctionIds: [6],
      moduleSlots: expect.objectContaining({
        HULL: 1,
        ENERGY_WEAPON: 1,
        TORPEDO_BANK: 1,
      }),
    });
    expect(service.getShipClassSlotRule('FRIGATE')).toMatchObject({
      allowedBuildingFunctionIds: [7],
      moduleSlots: expect.objectContaining({
        HULL: 1,
        ENERGY_WEAPON: 1,
        TORPEDO_BANK: 1,
      }),
    });
    expect(service.getAllShipClassSlotRules().length).toBeGreaterThanOrEqual(6);
  });

  it('uses documented shipyard overrides for Rebel freight hulls', () => {
    expect(service.getShipClassDefByKey('REBEL_FREIGHTER_HAWK')).toMatchObject({
      allowedBuildingFunctionIds: [4, 5],
    });
    expect(service.getShipClassDefByKey('REBEL_FREIGHTER_GR75')).toMatchObject({
      allowedBuildingFunctionIds: [6, 7],
    });
  });

  it('keeps every SWU ship class linked to its STU rump data and module rules', () => {
    const definitions = service.getShipClassDefs();
    expect(definitions.length).toBeGreaterThanOrEqual(44);

    for (const definition of definitions.filter(
      // Escape pods have no rump stats of their own (STU sets hull 1 at launch).
      (entry) => entry.role !== 'CONSTRUCTION' && entry.category !== 'STATION' && entry.category !== 'ESCAPE_POD',
    )) {
      // SWU hulls carry their own balanced stats and crew; the STU rump only supplies module rules.
      expect(definition.stuRumpId).toBeDefined();
      expect(service.getShipyardRumpStats(definition.stuRumpId)).toBeDefined();
      expect(
        service.getShipyardRumpModuleRules(definition.stuRumpId),
      ).toBeDefined();
    }
  });

  it('uses only STU-compatible modules in each buildable hangar buildplan', () => {
    // Salvage-only wrecks come with their historic fit (e.g. N-1 with class 2 modules).
    for (const hangar of service.getAllHangarShipDefs().filter((entry) => !entry.salvageOnly)) {
      const shipClass = service.getShipClassDefByKey(hangar.shipClassKey)!;
      for (const commodityId of hangar.defaultModuleCommodityIds) {
        const item = service.getFabricationItemByOutputCommodity(commodityId);
        expect(item).toBeDefined();
        expect(
          service.isShipyardModuleAllowedForShipClass(item!, shipClass),
        ).toBe(true);
      }
    }
  });
});

describe('GameDataService building function mapping', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = new GameDataService();
    service.onModuleInit();
  });

  it('maps headquarters to colony central', () => {
    expect(
      service.buildingHasFunction(82010100, FUNCTIONS.COLONY_CENTRAL),
    ).toBe(true);
    expect(service.getBuilding(82010100)?.functions).toContain(
      FUNCTIONS.COLONY_CENTRAL,
    );
  });

  it('maps airfields and shipyards by function instead of hardcoded building ids', () => {
    expect(service.buildingHasFunction(81110100, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(service.buildingHasFunction(81120100, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(service.buildingHasFunction(81130100, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(
      service.buildingHasFunction(85010100, FUNCTIONS.REPAIR_STATION),
    ).toBe(false);
    expect(
      service.buildingHasFunction(85190100, FUNCTIONS.REPAIR_STATION),
    ).toBe(true);
    expect(service.getBuildingFunction(FUNCTIONS.REPAIR_STATION)).toMatchObject(
      {
        key: 'REPAIR_STATION',
        name: 'Reparaturstation',
      },
    );
    expect(service.getBuilding(81130100)).toMatchObject({
      name: 'Raumhafen',
      epsCost: 240,
      epsProc: -7,
      bevUse: 18,
      costs: { buildTime: 14400 },
      production: [{ commodityId: 1801, amount: 20 }],
      resourceCosts: [
        { commodityId: 2, amount: 71 },
        { commodityId: 4, amount: 96 },
        { commodityId: 21, amount: 62 },
      ],
    });
    expect(
      service.buildingHasFunction(85110100, FUNCTIONS.FIGHTER_SHIPYARD),
    ).toBe(true);
    expect(
      service
        .getBuildingsByFunction(FUNCTIONS.FIGHTER_SHIPYARD)
        .map((b) => b.id),
    ).toContain(85110100);
  });

  it('maps planetary defense functions', () => {
    expect(
      service.buildingHasFunction(100030100, FUNCTIONS.ENERGY_PHALANX),
    ).toBe(true);
    expect(
      service.buildingHasFunction(100040100, FUNCTIONS.PARTICLE_PHALANX),
    ).toBe(true);
    expect(
      service.buildingHasFunction(100050100, FUNCTIONS.ANTI_PARTICLE),
    ).toBe(true);
  });

  it('maps academy, warehouse and module fabrication buildings', () => {
    expect(service.buildingHasFunction(51010100, FUNCTIONS.ACADEMY)).toBe(true);
    expect(service.buildingHasFunction(81210100, FUNCTIONS.WAREHOUSE)).toBe(
      true,
    );
    expect(
      service.buildingHasFunction(81810100, FUNCTIONS.MODULEFAB_TYPE1_LVL1),
    ).toBe(true);
  });

  it('exposes building function definitions', () => {
    expect(service.getBuildingFunction(FUNCTIONS.ACADEMY)).toMatchObject({
      id: FUNCTIONS.ACADEMY,
      key: 'ACADEMY',
    });
    expect(service.getAllBuildingFunctions().length).toBeGreaterThanOrEqual(29);
  });
});
