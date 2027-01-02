import { shipFitModules } from '../spacecraft/ship-commissioning';
import { hangarFit } from '../spacecraft/small-craft-launch';
import { SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import { catalogDomains, catalogIds } from './testing/real-game-data';
const researchIds = catalogIds.technology.map;
import { validateCatalog } from '../../database/migrations/support/catalog-relations-v1';
import { loadRealGameData } from './testing/real-game-data';
import { GameDataService } from './game-data.service';

describe('GameDataService research validation', () => {
  it('rejects technology data without an explicit faction', () => {
    const {faction: _faction, ...tech} = loadRealGameData().getTechTree()[0];
    expect(() => validateCatalog('research', {technologies: [tech]})).toThrow('Ungültige explizite Spieldaten');
  });
});

describe('GameDataService research ship rewards', () => {
  let service: GameDataService;
  let slotIds: string[];

  beforeAll(() => {
    service = loadRealGameData();
    const shipClass = service.getShipClassDefByKey('REBEL_FIGHTER_Y_WING')!;
    slotIds = service
      .getShipClassSlotRuleForShipClass(shipClass)!
      .slots.map((slot) => slot.slotId);
  });

  const loadWith = (shipReward?: unknown) => {
    service['techTree'] = [{...loadRealGameData().getTechTree()[0], id:10, faction:'REBEL_ALLIANCE', dependencies:[],
      shipReward: shipReward as never}];
    (service as any).validateShipRewards();
    return service.getTechTree();
  };

  const completeReward = () => ({
    faction: 'REBEL_ALLIANCE',
    techId: 10,
    shipClassKey: 'REBEL_FIGHTER_Y_WING',
    moduleSelections: slotIds.map((slotId) => ({ slotId, commodityId: 800000086 })),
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

  it.each(['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'])('allows %s the same number of colonies, home planet included', (faction) => {
    const limits = { planet: 0, moon: 0, asteroid: 0 };
    for (const tech of loadRealGameData().getTechTree())
      if (tech.faction === faction)
        for (const { type, amount } of [tech.colonyLimit ?? []].flat()) limits[type] += amount;
    expect(limits).toEqual({ planet: 4, moon: 4, asteroid: 1 });
  });

  it('grants the STU stations award with Raumkonstrukt (sc-AUD-28)', () => {
    const productive = loadRealGameData();
    const awarded = productive
      .getTechTree()
      .filter((tech) => tech.awardKey === 'RESEARCH_STATIONS')
      .map((tech) => [tech.id, tech.faction, tech.name]);
    expect(awarded).toEqual([
      [800900290, 'REBEL_ALLIANCE', 'Raumkonstrukt'],
      [800900049, 'GALACTIC_EMPIRE', 'Raumkonstrukt'],
    ]);
  });

  it('maps the free research ships of both factions', () => {
    const productive = loadRealGameData();
    const rewards = productive
      .getTechTree()
      .filter((tech) => tech.shipReward)
      .map((tech) => [tech.id, tech.shipReward!.shipClassKey]);
    expect(rewards).toEqual(
      expect.arrayContaining([
        [800900358, 'SALVAGE_SHUTTLE_SHEATHIPEDE'],
        [800900355, 'SALVAGE_FREIGHTER_MAXILLIPEDE'],
        [800900340, 'REBEL_CORVETTE_BRAHATOK'],
        [800900117, 'SALVAGE_SHUTTLE_SHEATHIPEDE'],
        [800900114, 'SALVAGE_FREIGHTER_MAXILLIPEDE'],
        [800900099, 'EMPIRE_CORVETTE_LISTENER'],
      ]),
    );
    expect(rewards).toHaveLength(6);
  });
});

const FUNCTIONS = {
  COLONY_CENTRAL: 800400001,
  ENERGY_PHALANX: 800400018,
  PARTICLE_PHALANX: 800400019,
  ANTI_PARTICLE: 800400020,
  AIRFIELD: 800400025,
  FIGHTER_SHIPYARD: 800400026,
  REPAIR_STATION: 800400014,
  WAREHOUSE: 800400015,
  TORPEDO_FAB: 800400030,
  MODULEFAB_TYPE1_LVL1: 800400002,
  MODULEFAB_TYPE2_LVL1: 800400005,
  MODULEFAB_TYPE3_LVL1: 800400008,
  ACADEMY: 800400012,
};

describe('GameDataService commodity semantics', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('derives STU transfer, trade, and storage semantics', () => {
    expect(service.getCommodity(800000276)).toMatchObject({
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
    expect(service.getCommodity(800000001)).toMatchObject({
      isBeamable: true,
      isTradeable: false,
    });
    expect(service.getCommodity(800000364)).toMatchObject({
      bound: true,
      isBeamable: true,
    });
    expect(service.getCommodity(800000005)).toMatchObject({
      visible: false,
      isBeamable: false,
      isTradeable: false,
      isSaveable: false,
      isEffect: true,
    });
    expect(service.getCommodity(800000224)).toMatchObject({
      isDeposit: true,
    });
  });

  it('removes obsolete research lab capacity consumers from research centers', () => {
    for (const building of service.getAllBuildings()) {
      const producesResearchPoints = building.production.some(
        (entry) => entry.commodityId >= 800000248 && entry.commodityId <= 800000254,
      );
      if (!producesResearchPoints) continue;

      expect(building.production).not.toContainEqual(
        expect.objectContaining({
          commodityId: 800000247,
          amount: expect.any(Number),
        }),
      );
    }
  });
});

describe('GameDataService colony class deposits', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('exposes colony-class deposit definitions and growth rate', () => {
    // STU: only asteroid classes have deposits, and no base production.
    expect(service.getColonyClassDeposits(800800001)).toEqual([]);
    expect(service.getColonyClassDeposits(800800044)).toContainEqual({
      commodityId: 800000225,
      minAmount: 84,
      maxAmount: 167,
    });
    expect(service.getColonyClass(800800044)?.baseProduction).toEqual([]);
    expect(service.getColonyClass(800800001)).toMatchObject({
      bevGrowthRate: 100,
    });
  });
});

describe('GameDataService terraforming', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('loads curated STU-like terraforming options', () => {
    expect(service.getTerraforming(800700001)).toMatchObject({
      fromFieldType: '801000004',
      toFieldType: '801000001',
      energyCost: 25,
    });
    expect(
      service.getTerraformingForFieldType(801000004).map((option) => option.id),
    ).toContain('800700001');
  });
});

describe('GameDataService building upgrades', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('loads curated STU-like building upgrades', () => {
    expect(service.getBuildingUpgradesForBuilding(800300013)).toContainEqual(
      expect.objectContaining({
        fromBuildingId: 800300013,
        toBuildingId: 800300014,
      }),
    );
    expect(service.getBuildingUpgrade(800600001)).toMatchObject({
      energyCost: 32,
      costs: [{ commodityId: 800000276, amount: 30 }],
    });
  });

  it('offers the STU research-centre chain with energy-only downgrades', () => {
    const fromLevel2 = service.getBuildingUpgradesForBuilding(800300439);
    expect(fromLevel2).toContainEqual(
      expect.objectContaining({ toBuildingId: 800300443 }),
    );
    expect(fromLevel2).toContainEqual(
      expect.objectContaining({
        toBuildingId: 800300435,
        downgrade: true,
        costs: [],
        energyCost: 72,
      }),
    );
    expect(service.getBuildingUpgradesForBuilding(800300443)).toContainEqual(
      expect.objectContaining({ toBuildingId: 800300451 }),
    );
  });
});

describe('GameDataService social effects', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('loads curated social effect mappings', () => {
    expect(service.getSocialEffects()).toMatchObject({
      lifeStandardCommodityId: 800000211,
      fallback: {
        primaryEffectCommodityId: 800000005,
        secondaryEffectCommodityId: 800000241,
      },
    });
    expect(service.getCommodity(800000211)).toBeDefined();
    expect(service.getCommodity(800000005)).toBeDefined();
    expect(service.getCommodity(800000241)).toBeDefined();
  });
});

describe('GameDataService weapon-shield modifiers', () => {
  it('returns exact stored values, including zero, and rejects missing pairs', () => {
    const domains = structuredClone(catalogDomains) as any;
    domains.combat.modifiers.push(
      { weaponFamily: 'TEST', shieldFamily: 'ZERO', modifier: 0 },
      { weaponFamily: 'TEST', shieldFamily: 'CUSTOM', modifier: 137 },
    );
    const service = GameDataService.fromFixture(domains);

    expect(service.getWeaponShieldModifier('TEST', 'ZERO')).toBe(0);
    expect(service.getWeaponShieldModifier('TEST', 'CUSTOM')).toBe(137);
    expect(() => service.getWeaponShieldModifier('TEST', 'MISSING')).toThrow(
      'Waffen-/Schildmodifikator fehlt: TEST/MISSING',
    );
  });
});

describe('GameDataService torpedo types', () => {
  let service: GameDataService;

  beforeAll(() => {
    service = loadRealGameData();
  });

  it('loads all torpedo specialization paths', () => {
    expect(
      service
        .getAllTorpedoTypes()
        .map((torpedo) => [torpedo.id, torpedo.damageType]),
    ).toEqual([
      [800200001, 'PROTON'],
      [800200002, 'PROTON'],
      [800200003, 'PROTON'],
      [800200004, 'QUANTUM'],
      [800200005, 'HEAVY_QUANTUM'],
      [800200006, 'PLASMA'],
      [800200007, 'HEAVY_PLASMA'],
    ]);
    expect(service.getTorpedoTypeByCommodity(800000387)).toMatchObject({
      id: 800200006,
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
    service = loadRealGameData();
  });

  it('loads the complete repair component catalog with STU costs', () => {
    expect(service.getFabricationItem('component.repair.spare-part')).toMatchObject({
      queueType: 'MODULE',
      displayName: 'Instandhaltungsset',
      outputCommodityId: 800000003,
      energyCost: 2,
      researchId: null,
      buildingFunctionIds: [800400021],
      costs: [
        { commodityId: 800000276, amount: 5 },
        { commodityId: 800000343, amount: 4 },
        { commodityId: 800000277, amount: 3 },
        { commodityId: 800000284, amount: 2 },
        { commodityId: 800000374, amount: 1 },
      ],
    });
    expect(
      service.getFabricationItem('component.repair.system-component'),
    ).toMatchObject({
      queueType: 'MODULE',
      displayName: 'Schiffssystem-Baugruppe',
      outputCommodityId: 800000004,
      energyCost: 3,
      researchId: null,
      buildingFunctionIds: [800400022],
      costs: [
        { commodityId: 800000337, amount: 1 },
        { commodityId: 800000339, amount: 1 },
        { commodityId: 800000340, amount: 1 },
        { commodityId: 800000341, amount: 1 },
        { commodityId: 800000342, amount: 1 },
        { commodityId: 800000335, amount: 1 },
        { commodityId: 800000343, amount: 1 },
      ],
    });
  });

  it('loads representative module and torpedo fabrication items', () => {
    expect(service.getFabricationItem('torpedo.micro-proton')).toMatchObject({
      queueType: 'TORPEDO',
      outputCommodityId: 800000382,
      buildingFunctionIds: [FUNCTIONS.TORPEDO_FAB],
    });
    expect(
      service.getFabricationItem('module.weapon.turbolaser-k1'),
    ).toMatchObject({
      queueType: 'MODULE',
      outputCommodityId: 800000104,
      moduleType: 'Leichter Turbolaser',
      moduleCategory: 'WEAPONS',
      moduleLevel: 1,
      buildingFunctionIds: [FUNCTIONS.MODULEFAB_TYPE1_LVL1],
    });
    expect(service.getFabricationItem('utility.probe-buoy')).toMatchObject({
      queueType: 'MODULE',
      outputCommodityId: 800000389,
      researchId: null, researchRequirements: expect.arrayContaining([{faction:'REBEL_ALLIANCE',techId:800900453},{faction:'GALACTIC_EMPIRE',techId:800900210}]),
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
      800000033, 800000034, 800000035, 800000036, 800000037, 800000038, 800000040, 800000041, 800000042, 800000043,
      800000044, 800000045, 800000047, 800000048, 800000049, 800000050, 800000051, 800000052,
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
    expect(service.getFabricationItemByOutputCommodity(800000047)?.moduleType).toBe(
      'Militär-Deflektorschild',
    );
    expect(service.getFabricationItemByOutputCommodity(800000040)?.moduleType).toBe(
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
      800000010, 800000011, 800000012, 800000013, 800000014, 800000015, 800000017, 800000018, 800000019, 800000020,
      800000021, 800000022, 800000024, 800000025, 800000026, 800000027, 800000028, 800000029, 800000150, 800000151,
      800000152, 800000153, 800000154, 800000155, 800000156, 800000157, 800000158, 800000159, 800000160, 800000161,
      800000162, 800000163, 800000164, 800000165, 800000166, 800000167,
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
      800000175, 800000176, 800000177, 800000178, 800000179, 800000180, 800000181, 800000182, 800000183, 800000184,
      800000185, 800000186,
    ]) {
      expect(
        service.getFabricationItemByOutputCommodity(commodityId)?.moduleType,
      ).toBe('Schwerer Turbolaser');
    }
    for (const commodityId of [800000122, 800000123, 800000124, 800000125, 800000126, 800000127]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Protonentorpedo-Werfer');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [800000128, 800000129, 800000130, 800000131, 800000132, 800000133]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Imperiale Torpedorampe');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [800000193, 800000194, 800000195, 800000196, 800000197, 800000198]) {
      const item = service.getFabricationItemByOutputCommodity(commodityId);
      expect(item?.moduleType).toBe('Mehrfach-Torpedorampe');
      expect(item).toMatchObject({
        shipyardType: 'TORPEDO_BANK',
        shipyardGroup: 'OFFENSE_SYSTEMS',
      });
    }
    for (const commodityId of [
      800000104, 800000105, 800000106, 800000107, 800000108, 800000109, 800000110, 800000111, 800000112, 800000113,
      800000114, 800000115, 800000175, 800000176, 800000177, 800000178, 800000179, 800000180, 800000181, 800000182,
      800000183, 800000184, 800000185, 800000186,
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
        commodityIds: [800000104, 800000105, 800000106, 800000107, 800000108, 800000109],
        name: 'Blasterkanone',
      },
      {
        faction: 'REBEL_ALLIANCE',
        commodityIds: [800000175, 800000176, 800000177, 800000178, 800000179, 800000180],
        name: 'Schwere Blasterkanone',
      },
      {
        faction: 'GALACTIC_EMPIRE',
        commodityIds: [800000110, 800000111, 800000112, 800000113, 800000114, 800000115],
        name: 'Turbolaser',
      },
      {
        faction: 'GALACTIC_EMPIRE',
        commodityIds: [800000181, 800000182, 800000183, 800000184, 800000185, 800000186],
        name: 'Schwerer Turbolaser',
      },
    ];

    for (const { faction, commodityIds, name } of families) {
      for (const commodityId of commodityIds) {
        const item = service.getFabricationItemByOutputCommodity(commodityId);
        expect(item).toMatchObject({
          faction,
          displayName: `${name} (Klasse ${item?.moduleLevel})`,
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
      const refs = Object.entries(researchIds).filter(([key]) => key.endsWith('/'+researchId)).map(([key,techId]) => ({faction:key.split('/')[0],techId}));
      expect(service.getFabricationItem(itemKey)).toMatchObject({
        queueType: 'MODULE', shipyardType: 'SPECIAL',
        ...(refs.length === 1 ? {researchId: refs[0].techId} : {researchId: null, researchRequirements: expect.arrayContaining(refs)}),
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
      researchId: 800900215,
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
    service = loadRealGameData();
  });

  it('loads current airfield hangar definitions', () => {
    expect(service.getHangarShipDef('REBEL_SHUTTLE_U_WING')).toMatchObject({
      hangarCommodityId: 800000319,
      airfieldFunctionId: FUNCTIONS.AIRFIELD,
      startEnergyCost: 150,
      buildEnergyCost: 90,
      defaultModuleCommodityIds: [
        800000010, 800000033, 800000062, 800000072, 800000086, 800000098, 800000200, 800000134, 800000104, 800000122,
      ],
    });
    expect(service.getHangarShipDefByCommodity(800000314)).toMatchObject({
      shipClassKey: 'REBEL_FIGHTER_B_WING',
    });
    expect(service.getHangarShipDefByCommodity(800000292)).toMatchObject({
      shipClassKey: 'EMPIRE_FIGHTER_TIE_SA',
    });
    expect(service.getHangarShipDef('REBEL_SHUTTLE_LAAT')).toBeUndefined();
    // Buildable hangar hulls plus the salvage-only wrecks and supply cruisers.
    expect(service.getAllHangarShipDefs()).toHaveLength(33);

    expect(service.getHangarShipDef('REBEL_FIGHTER_X_WING')).toMatchObject({
      hangarCommodityId: 800000290,
      defaultModuleCommodityIds: [
        800000010, 800000033, 800000062, 800000072, 800000086, 800000098, 800000200, 800000134, 800000175, 800000122,
      ],
    });
  });

  it('gives the mass-produced TIEs one fit without shield and hyperdrive, cheaper than an X-Wing', () => {
    const stats = new SpacecraftStatsService(service);
    const units = (key: string) => service.getHangarShipDef(key)!.buildCosts.reduce((sum, cost) => sum + cost.amount, 0);
    const xWing = units('REBEL_FIGHTER_X_WING');
    const ties = service.getShipClassDefs().filter((def) => service.isMassProduced(def));
    expect(ties.map(({ key }) => key).sort()).toEqual(['EMPIRE_FIGHTER_TIE_INTERCEPTOR', 'EMPIRE_FIGHTER_TIE_LN', 'EMPIRE_FIGHTER_TIE_SA']);
    const seen = Object.fromEntries(ties.map((def) => {
      const { shieldsMax, warpdriveMax, hullMax } = stats.calculateStats(def as never, shipFitModules(hangarFit(service, def as never), undefined));
      return [def.key.split('_').pop(), [hullMax, shieldsMax, warpdriveMax, Math.round((100 * units(def.key)) / xWing), service.getHangarShipDef(def.key)!.defaultTorpedoAmount]];
    }));
    expect(seen).toEqual({ LN: [140, 0, 0, 50, 0], INTERCEPTOR: [100, 0, 0, 55, 0], SA: [175, 0, 0, 86, 10] });
    expect(service.isMassProduced({ key: 'REBEL_FIGHTER_X_WING' })).toBe(false);
  });

  it('leaves only X-, Y- and B-Wing to the designer; every other hangar hull is still built as a hull', () => {
    const buildable = service.getAllHangarShipDefs().filter((def) => !def.salvageOnly)
      .map((def) => service.getShipClassDefByKey(def.shipClassKey)!);
    const designerOnly = buildable.filter((def) => service.isDesignerOnlyFighter(def)).map(({ key }) => key).sort();
    expect(designerOnly).toEqual(['REBEL_FIGHTER_B_WING', 'REBEL_FIGHTER_X_WING', 'REBEL_FIGHTER_Y_WING']);
    for (const key of designerOnly) expect(service.getShipClassSlotRuleForShipClass({ key } as never)).toBeTruthy();
  });

  it('loads STU hangar buildplans for colonizers, freighters and workbees', () => {
    expect(service.getHangarShipDef('REBEL_COLONIZER_ICARUS')).toMatchObject({
      startEnergyCost: 20,
      startCosts: [{ commodityId: 800000353, amount: 20 }],
      crewRequired: 0,
      defaultModuleCommodityIds: [
        800000010, 800000033, 800000062, 800000072, 800000086, 800000098, 800000134,
      ],
    });
    expect(service.hasFullyLoadedStart('REBEL_COLONIZER_ICARUS')).toBe(true);
    expect(service.hasFullyLoadedStart('EMPIRE_COLONIZER_SENTINEL')).toBe(true);
    expect(service.hasFullyLoadedStart('NEUTRAL_FREIGHTER_YT1300')).toBe(false);
    expect(service.getHangarShipDef('REBEL_FREIGHTER_HAWK')).toMatchObject({
      startEnergyCost: 20,
      crewRequired: 1,
      defaultModuleCommodityIds: [
        800000010, 800000033, 800000062, 800000072, 800000086, 800000098, 800000200, 800000134, 800000104,
      ],
    });
    expect(service.getHangarShipDef('REBEL_WORKBEE_DROID')).toMatchObject({
      startEnergyCost: 10,
      defaultModuleCommodityIds: [800000010, 800000062, 800000200, 800000098],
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
    service = loadRealGameData();
  });

  it('loads shipyard compatibility and module slot rules', () => {
    expect(service.getShipClassSlotRuleForShipClass({ key: 'REBEL_FRIGATE_CR90' }))
      .toMatchObject({ shipClassKey: 'REBEL_FRIGATE_CR90', layoutKey: 'frigate-layout' });
    expect(service.getAllShipClassSlotRules().length).toBeGreaterThanOrEqual(6);
  });

  it('gives fighters and shuttles no special slot and no special module, but keeps them on gunboats', () => {
    const specialItems = service.getAllFabricationItems().filter((item) => item.shipyardType === 'SPECIAL');
    const specialSlots = (hull: { key: string; category: string }) =>
      service.getShipClassSlotRuleForShipClass(hull)?.slots.filter((slot) => slot.moduleCategory === 'SPECIAL').length;
    const hulls = service.getShipClassDefs().filter((hull) => /_(FIGHTER|SHUTTLE)_/.test(hull.key));
    expect(hulls).toHaveLength(15);
    for (const hull of hulls) {
      expect([hull.key, specialSlots(hull)]).toEqual([hull.key, 0]);
      expect(specialItems.filter((item) => service.isShipyardModuleAllowedForShipClass(item, hull))).toEqual([]);
    }
    expect(['SALVAGE_CORVETTE_LAAT_I', 'SALVAGE_CORVETTE_ST_70', 'NEUTRAL_CORVETTE_K52']
      .map((key) => specialSlots(service.getShipClassDefByKey(key)!))).not.toContain(0);
  });

  it('uses documented shipyard overrides for Rebel freight hulls', () => {
    expect(service.getShipClassDefByKey('REBEL_FREIGHTER_HAWK')).toMatchObject({
      allowedBuildingFunctionIds: [800400025, 800400026],
    });
    expect(service.getShipClassDefByKey('REBEL_FREIGHTER_GR75')).toMatchObject({
      allowedBuildingFunctionIds: [800400027, 800400028],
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
      expect(definition.key).toBeDefined();
      expect(service.getShipyardRumpStats(definition.key)).toBeDefined();
      expect(
        service.getShipyardRumpModuleRules(definition.key),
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
    service = loadRealGameData();
  });

  it('maps headquarters to colony central', () => {
    expect(
      service.buildingHasFunction(800300535, FUNCTIONS.COLONY_CENTRAL),
    ).toBe(true);
    expect(service.getBuilding(800300535)?.functions).toContain(
      FUNCTIONS.COLONY_CENTRAL,
    );
  });

  it('gives buildings on other terrain the functions of their building', () => {
    const buildings = service.getAllBuildings();
    const reachable = new Set([
      ...buildings.flatMap((building) => (building.fieldAlternatives ?? []).map((variant) => variant.alternateBuildingId)),
      ...buildings.flatMap((building) => service.getBuildingUpgradesForBuilding(building.id)).map((upgrade) => upgrade.toBuildingId),
    ]);
    const variants = buildings.filter((building) => !building.visible && reachable.has(building.id));
    const differing = variants.filter((variant) => {
      const base = service.getBuilding(variant.id - 1);
      return base?.name === variant.name && String(service.getBuildingFunctions(variant.id)) !== String(service.getBuildingFunctions(base.id));
    });
    expect(variants.length).toBeGreaterThan(36);
    expect(differing.map(({ id, name }) => `${id} ${name}`)).toEqual([]);
    expect(service.buildingHasFunction(800300512, FUNCTIONS.AIRFIELD)).toBe(true);
  });

  it('maps airfields and shipyards by function instead of hardcoded building ids', () => {
    expect(service.buildingHasFunction(800300503, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(service.buildingHasFunction(800300507, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(service.buildingHasFunction(800300511, FUNCTIONS.AIRFIELD)).toBe(
      true,
    );
    expect(
      service.buildingHasFunction(800300567, FUNCTIONS.REPAIR_STATION),
    ).toBe(false);
    expect(
      service.buildingHasFunction(800300591, FUNCTIONS.REPAIR_STATION),
    ).toBe(true);
    expect(service.getBuildingFunction(FUNCTIONS.REPAIR_STATION)).toMatchObject(
      {
        key: 'REPAIR_STATION',
        name: 'Reparaturstation',
      },
    );
    expect(service.getBuilding(800300511)).toMatchObject({
      name: 'Raumhafen',
      epsCost: 240,
      epsProc: -7,
      bevUse: 18,
      costs: { buildTime: 14400 },
      production: [{ commodityId: 800000256, amount: 20 }],
      resourceCosts: [
        { commodityId: 800000276, amount: 71 },
        { commodityId: 800000343, amount: 96 },
        { commodityId: 800000284, amount: 62 },
      ],
    });
    expect(
      service.buildingHasFunction(800300571, FUNCTIONS.FIGHTER_SHIPYARD),
    ).toBe(true);
    expect(
      service
        .getBuildingsByFunction(FUNCTIONS.FIGHTER_SHIPYARD)
        .map((b) => b.id),
    ).toContain(800300571);
  });

  it('maps planetary defense functions', () => {
    expect(
      service.buildingHasFunction(800300005, FUNCTIONS.ENERGY_PHALANX),
    ).toBe(true);
    expect(
      service.buildingHasFunction(800300007, FUNCTIONS.PARTICLE_PHALANX),
    ).toBe(true);
    expect(
      service.buildingHasFunction(800300009, FUNCTIONS.ANTI_PARTICLE),
    ).toBe(true);
  });

  it('maps academy, warehouse and module fabrication buildings', () => {
    expect(service.buildingHasFunction(800300369, FUNCTIONS.ACADEMY)).toBe(true);
    expect(service.buildingHasFunction(800300515, FUNCTIONS.WAREHOUSE)).toBe(
      true,
    );
    expect(
      service.buildingHasFunction(800300519, FUNCTIONS.MODULEFAB_TYPE1_LVL1),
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

it('exposes alternate numeric terrain identities from the surface catalog', () => {
  const { terrainBaseTypes } = loadRealGameData().getFieldCategoriesSummary();
  expect(terrainBaseTypes['801000002']).toBe(801000001);
  expect(terrainBaseTypes['801000001']).toBeUndefined();
  expect(terrainBaseTypes['801000266']).toBeUndefined();
  expect(terrainBaseTypes.OO10).toBeUndefined();
});
