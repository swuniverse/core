jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftOperatingMode: { NORMAL: 'NORMAL', STANDBY: 'STANDBY' },
  AlertState: { GREEN: 'GREEN', YELLOW: 'YELLOW', RED: 'RED' },
  SpacecraftKind: { SHIP: 'SHIP', STATION: 'STATION' },
  SpacecraftStatus: {
    IDLE: 'IDLE',
    IN_COMBAT: 'IN_COMBAT',
    DESTROYED: 'DESTROYED',
  },
}));
jest.mock('../spacecraft/entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../colony/entities/colony-stats.entity', () => ({
  ColonyStats: class ColonyStats {},
}));
jest.mock('../spacecraft/spacecraft-crew.service', () => ({
  SpacecraftCrewService: class SpacecraftCrewService {},
}));
jest.mock('../spacecraft/spacecraft-destruction.service', () => ({
  SpacecraftDestructionService: class SpacecraftDestructionService {},
}));
jest.mock('../messaging/messaging.service', () => ({
  MessagingService: class MessagingService {},
}));

import { CombatService } from './combat.service';
import { BattleResolverService } from './battle-resolver.service';
import { SpacecraftStatus } from '../spacecraft/entities/spacecraft.entity';
import { ColonyDefenseService } from '../colony/colony-defense.service';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogBuilding = (sourceId: number) => catalogIds.building.map[String(sourceId)];
const catalogFunction = (sourceId: number) => catalogIds.buildingFunction.map[String(sourceId)];
const catalogTorpedo = (sourceId: number) => catalogIds.torpedo.map[String(sourceId)];

function createService() {
  const shipRepo = {
    findOne: jest.fn(),
    find: jest.fn<Promise<any[]>, any[]>(async () => []),
    save: jest.fn(async (value) => value),
  };
  const moduleRepo = {
    find: jest.fn<Promise<any[]>, any[]>(async () => []),
    save: jest.fn(async (value) => value),
    manager: {
      findOneBy: jest.fn<Promise<any>, any[]>(async () => null),
      find: jest.fn<Promise<any[]>, any[]>(async () => []),
    },
  };
  const colonyRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
  };
  const colonyStatsRepo = { save: jest.fn(async (value) => value) };
  const colonyFieldRepo = { save: jest.fn(async (value) => value) };
  const engine = {
    resolveCombat: jest.fn(async () => ({
      attackerDestroyed: false,
      defenderDestroyed: false,
      rounds: [],
      winner: 'attacker',
    })),
    resolveBattle: jest.fn(async (attackers: any[], defenders: any[]) => ({
      rounds: [],
      winner: 'draw',
      destroyedShipIds: [],
      attackerShipIds: attackers.map(({ ship }) => ship.id),
      defenderShipIds: defenders.map(({ ship }) => ship.id),
    })),
  };
  const gateway = { emitToUser: jest.fn() };
  const spacecraftCrewService = { hasEnoughCrew: jest.fn(async () => true) };
  const storageService = { lowerStorage: jest.fn(async () => 1) };
  const colonyDefenseService = new ColonyDefenseService(
    storageService as any,
    {
      getTorpedoType: jest.fn((id: number) =>
        id === catalogTorpedo(81) ? { id: catalogTorpedo(81), commodityId: 800000382, baseDamage: 90 } : undefined,
      ),
    } as any,
  );
  const gameData = {
    getBuilding: jest.fn((id: number) =>
      id === catalogBuilding(100030100) ? { id, name: 'Schildgenerator' } : undefined,
    ),
    getTorpedoType: jest.fn((id: number) =>
      id === catalogTorpedo(81)
        ? { id: catalogTorpedo(81), commodityId: 800000382, name: 'Micro', baseDamage: 90 }
        : undefined,
    ),
    getBuildingFunctions: jest.fn((buildingId: number) => {
      if (buildingId === catalogBuilding(100010100)) return [catalogFunction(24)];
      if (buildingId === catalogBuilding(100020100)) return [catalogFunction(25)];
      if (buildingId === catalogBuilding(100030100)) return [catalogFunction(26)];
      if (buildingId === catalogBuilding(100040100)) return [catalogFunction(27)];
      if (buildingId === catalogBuilding(100050100)) return [catalogFunction(28)];
      return [];
    }),
  };
  const colonyEventService = {
    createActionEvent: jest.fn(async (value) => value),
  };
  const colonyDamageService = {
    damageField: jest.fn<any, any[]>((field, integrityLoss) => ({
      fieldIndex: field.fieldIndex,
      buildingId: field.buildingId,
      integrityBefore: field.integrity,
      integrityAfter: Math.max(0, field.integrity - integrityLoss),
      damage: Math.min(field.integrity, integrityLoss),
      status: 'DAMAGED',
    })),
  };
  const reportFormatter = {
    format: jest.fn((result) => result),
    formatBattle: jest.fn((result: any): any => ({
      rounds: [],
      outcome: { winner: result.winner, destroyedShipIds: result.destroyedShipIds },
    })),
  };
  const statistics = { countEvent: jest.fn(async () => undefined) };
  const destructionService = {
    destroyFromCombat: jest.fn(async () => undefined),
    saveCombatSurvivor: jest.fn(async (ship) => {
      await shipRepo.save(ship);
      return true;
    }),
  };
  const trackerService = {
    assertTrackedTarget: jest.fn(),
  };
  const gameEvents = { recordColony: jest.fn(async () => undefined) };
  const messaging = { sendSystem: jest.fn(async () => undefined), sendFromPlayer: jest.fn(async () => undefined) };
  const interactionContext = {
    load: jest.fn(async () => ({
      targetOnVacation: false,
      sourceCloaked: false,
      targetCloaked: false,
    })),
  };
  const battleResolver = new BattleResolverService(
    moduleRepo as any,
    engine as any,
    gateway as any,
    destructionService as any,
    reportFormatter as any,
    statistics as any,
    { prepare: jest.fn(async () => []) } as any,
  );
  const orbitAssignmentRepo = { find: jest.fn<Promise<any[]>, any[]>(async () => []) };
  const random = { integer: jest.fn((min: number, _max: number) => min) };
  const foreignCrewExperience = { grant: jest.fn(async () => undefined) };
  const service = new CombatService(
    shipRepo as any,
    moduleRepo as any,
    colonyRepo as any,
    colonyStatsRepo as any,
    colonyFieldRepo as any,
    spacecraftCrewService as any,
    colonyDefenseService as any,
    gameData as any,
    colonyEventService as any,
    colonyDamageService as any,
    destructionService as any,
    statistics as any,
    interactionContext as any,
    battleResolver as any,
    trackerService as any,
    gameEvents as any,
    messaging as any,
    orbitAssignmentRepo as any,
    undefined,
    random,
    foreignCrewExperience as any,
  );
  return {
    foreignCrewExperience,
    random,
    gameData,
    orbitAssignmentRepo,
    gameEvents,
    messaging,
    service,
    shipRepo,
    moduleRepo,
    colonyRepo,
    colonyStatsRepo,
    spacecraftCrewService,
    storageService,
    colonyEventService,
    colonyDamageService,
    colonyFieldRepo,
    engine,
    gateway,
    reportFormatter,
    battleResolver,
    statistics,
    destructionService,
    interactionContext,
    trackerService,
  };
}

describe('CombatService detected cloak attack', () => {
  const now = new Date('2026-11-16T12:00:00Z');
  beforeEach(() => jest.useFakeTimers().setSystemTime(now));
  afterEach(() => jest.useRealTimers());

  function setup() {
    const fixture = createService();
    const location = { id: 40, kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: 5, cy: 5 } };
    const attacker: any = {
      id: 2, userId: 1, status: 'IDLE', operatingMode: 'NORMAL', locationId: 40, location, fleetId: null,
      modules: [{ moduleType: 'Gravitationswellenscanner', category: 'SPECIAL', isActive: true }],
      runtimeSystems: { TACHYON_SCANNER: { active: true, integrity: 100, cooldown: 0, lastScanAt: now.getTime(), lastScanLocationId: 40 } },
    };
    const defender: any = {
      id: 3, userId: 2, status: 'IDLE', operatingMode: 'NORMAL', locationId: 40, location, fleetId: null,
      runtimeSystems: { CLOAK: { active: true, integrity: 100, cooldown: 0 } },
    };
    const partyDefender = { ...defender, runtimeSystems: { CLOAK: { ...defender.runtimeSystems.CLOAK } } };
    fixture.shipRepo.findOne.mockResolvedValueOnce(attacker).mockResolvedValueOnce(defender);
    fixture.shipRepo.find.mockResolvedValue([attacker, partyDefender]);
    fixture.interactionContext.load.mockResolvedValue({ targetOnVacation: false, sourceCloaked: false, targetCloaked: true });
    return { ...fixture, attacker, defender, partyDefender };
  }

  it('reveals the actual battle participant before fighting and persists the uncloaked survivor', async () => {
    const { service, partyDefender, engine, shipRepo } = setup();
    engine.resolveBattle.mockImplementation(async (attackers, defenders) => {
      expect(defenders[0].ship.runtimeSystems.CLOAK.active).toBe(false);
      return { rounds: [], winner: 'draw', destroyedShipIds: [], attackerShipIds: [2], defenderShipIds: [3] };
    });
    jest.advanceTimersByTime(299_999);
    await service.attack(2, 3, 1);
    expect(partyDefender.runtimeSystems.CLOAK.active).toBe(false);
    expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 3, runtimeSystems: expect.objectContaining({ CLOAK: expect.objectContaining({ active: false }) }) }));
  });

  it.each(['absent', 'expired', 'inactive', 'damaged', 'removed', 'moved', 'remote', 'own', 'vacation', 'crew', 'source cloak'])('rejects %s detection without revealing the target', async (guard) => {
    const { service, attacker, defender, partyDefender, engine, shipRepo, interactionContext, spacecraftCrewService } = setup();
    if (guard === 'absent') delete attacker.runtimeSystems.TACHYON_SCANNER.lastScanAt;
    if (guard === 'expired') jest.advanceTimersByTime(300_000);
    if (guard === 'inactive') attacker.runtimeSystems.TACHYON_SCANNER.active = false;
    if (guard === 'damaged') attacker.runtimeSystems.TACHYON_SCANNER.integrity = 0;
    if (guard === 'removed') attacker.modules = [];
    if (guard === 'moved') attacker.runtimeSystems.TACHYON_SCANNER.lastScanLocationId = 99;
    if (guard === 'remote') { defender.locationId = 41; defender.location = { id: 41, kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: 6, cy: 5 } }; }
    if (guard === 'own') defender.userId = attacker.userId;
    if (guard === 'vacation') interactionContext.load.mockResolvedValue({ targetOnVacation: true, sourceCloaked: false, targetCloaked: true });
    if (guard === 'source cloak') interactionContext.load.mockResolvedValue({ targetOnVacation: false, sourceCloaked: true, targetCloaked: true });
    if (guard === 'crew') spacecraftCrewService.hasEnoughCrew.mockResolvedValue(false);
    await expect(service.attack(2, 3, 1)).rejects.toThrow();
    expect(engine.resolveBattle).not.toHaveBeenCalled();
    expect(shipRepo.save).not.toHaveBeenCalled();
    expect(defender.runtimeSystems.CLOAK.active).toBe(true);
    expect(partyDefender.runtimeSystems.CLOAK.active).toBe(true);
  });

  it('rechecks the detection deadline after asynchronous preparation', async () => {
    const { service, shipRepo, engine, partyDefender } = setup();
    shipRepo.find.mockImplementation(async () => { jest.advanceTimersByTime(300_000); return []; });
    await expect(service.attack(2, 3, 1)).rejects.toThrow('Das Ziel ist nicht erreichbar');
    expect(engine.resolveBattle).not.toHaveBeenCalled();
    expect(partyDefender.runtimeSystems.CLOAK.active).toBe(true);
  });
});

describe('CombatService tracked attack', () => {
  it('requires the requested target to be marked by the attacker', async () => {
    const { service, shipRepo, trackerService } = createService();
    const attacker = {
      id: 2,
      userId: 1,
      status: 'IDLE',
      operatingMode: 'NORMAL',
      locationId: 40,
      location: { kind: 'GALAXY_FIELD', galaxyField: { id: 40, layerId: 1, cx: 5, cy: 5 } },
      fleetId: null,
    };
    const defender = {
      id: 3,
      userId: 2,
      status: 'IDLE',
      operatingMode: 'NORMAL',
      locationId: 40,
      location: { kind: 'GALAXY_FIELD', galaxyField: { id: 40, layerId: 1, cx: 5, cy: 5 } },
      fleetId: null,
    };
    shipRepo.findOne
      .mockResolvedValueOnce(attacker)
      .mockResolvedValueOnce(attacker)
      .mockResolvedValueOnce(defender);
    shipRepo.find.mockResolvedValue([attacker, defender]);

    await service.attackTracked(2, 3, 1);

    expect(trackerService.assertTrackedTarget).toHaveBeenCalledWith(attacker, 3);
  });
});

describe('CombatService attackColony', () => {
  const attacker = () => ({
    id: 7,
    name: 'Falke',
    userId: 1,
    status: SpacecraftStatus.IDLE,
    locationId: 40,
    location: {
      id: 40,
      kind: 'SYSTEM_FIELD',
      systemField: { starSystemId: 10, sx: 4, sy: 6, celestialObjectId: 20 },
    },
    hull: 500,
    hullMax: 500,
    shields: 0,
    runtimeSystems: {},
  });

  const colony = (
    fields: any[] = [
      {
        fieldIndex: 2,
        buildingId: 800300005,
        isActive: true,
        isBuilding: false,
        integrity: 100,
      },
    ],
  ): any => ({
    id: 5,
    name: 'Neu-Hoth',
    userId: 2,
    starSystemId: 10,
    systemFieldId: 30,
    systemField: { id: 30, starSystemId: 10, sx: 4, sy: 6 },
    celestialObjectId: 20,
    energy: 100,
    fields,
    stats: {
      shields: 300,
      maxShields: 4000,
      shieldFrequency: null,
      torpedoTypeId: null,
    },
  });

  it.each([
    ['effective vacation', true, true],
    ['pending vacation', false, false],
    ['no vacation', false, false],
  ])('protects a colony during %s', async (_label, effective, rejected) => {
    const { service, shipRepo, colonyRepo, interactionContext } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(colony());
    interactionContext.load.mockResolvedValue({
      targetOnVacation: effective,
      sourceCloaked: false,
      targetCloaked: false,
    });

    const action = service.attackColony(7, 5, 2, 1);

    if (rejected) {
      await expect(action).rejects.toThrow(
        'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!',
      );
    } else {
      await expect(action).resolves.toEqual(expect.objectContaining({
        defenderType: 'COLONY',
      }));
    }
  });

  it('rejects a disabled RPG ship (STU AttackBuilding)', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    shipRepo.findOne.mockResolvedValue({ ...attacker(), rpgPlotId: 7, disabled: true });
    colonyRepo.findOne.mockResolvedValue(colony());

    await expect(service.attackColony(7, 5, 2, 1)).rejects.toThrow('Das Schiff ist kampfunfähig');
  });

  it('absorbs incoming damage with colony shields', async () => {
    const {
      service,
      shipRepo,
      colonyRepo,
      moduleRepo,
      colonyStatsRepo,
      colonyEventService,
      colonyDamageService,
      gameEvents,
      foreignCrewExperience,
    } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(
      colony([
        {
          fieldIndex: 2,
          buildingId: 800300001,
          isActive: true,
          isBuilding: false,
        },
      ]),
    );
    moduleRepo.find.mockResolvedValue([
      {
        spacecraftId: 7,
        category: 'WEAPONS',
        level: 1,
        integrity: 100,
        isActive: true,
      },
    ]);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(result.defenderType).toBe('COLONY');
    expect(result.colonyShields).toBe(200);
    expect(result.damagedFields).toEqual([]);
    expect(colonyDamageService.damageField).not.toHaveBeenCalled();
    expect(gameEvents.recordColony).not.toHaveBeenCalled();
    expect(colonyStatsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ shields: 200 }),
    );
    expect(colonyEventService.createActionEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        colonyId: 5,
        userId: 2,
        type: 'COLONY_ATTACKED',
      }),
    );    // STU AttackBuilding: the attacker that fired, judged against the colony owner.
    expect(foreignCrewExperience.grant).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7 }),
      2,
      'ATTACK_FOREIGN_COLONY',
    );
  });

  it('damages colony fields when shields are down', async () => {
    const {
      service,
      shipRepo,
      colonyRepo,
      moduleRepo,
      colonyDamageService,
      colonyFieldRepo,
      gameEvents,
    } = createService();
    const target = colony([
      {
        fieldIndex: 2,
        buildingId: 800300005,
        isActive: true,
        isBuilding: false,
      },
    ]);
    target.stats.shields = 0;
    const damaged = [
      {
        fieldIndex: 2,
        buildingId: 800300005,
        integrityBefore: 100,
        integrityAfter: 0,
        damage: 100,
        status: 'DESTROYED',
      },
    ];
    colonyDamageService.damageField.mockReturnValue(damaged[0]);
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(target);
    moduleRepo.find.mockResolvedValue([
      {
        spacecraftId: 7,
        category: 'WEAPONS',
        level: 1,
        integrity: 100,
        isActive: true,
      },
    ]);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(result.damagedFields).toEqual(damaged);
    expect(colonyDamageService.damageField).toHaveBeenCalledWith(
      expect.objectContaining({ fieldIndex: 2 }),
      10,
    );
    expect(colonyFieldRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ fieldIndex: 2 }),
    );
    expect(result.rounds[0].log).toContainEqual(
      expect.objectContaining({ action: 'COLONY_SHIELD_ABSORB', value: 0 }),
    );
    expect(gameEvents.recordColony).toHaveBeenCalledWith(
      'Das Gebäude Schildgenerator auf Kolonie Neu-Hoth wurde von der Falke zerstört',
      target,
    );
  });

  it('rejects a selected field without a finished building', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(
      colony([{ fieldIndex: 4, buildingId: null, isBuilding: false }]),
    );

    await expect(service.attackColony(7, 5, 4, 1)).rejects.toThrow(
      'Auf dem gewählten Feld steht kein fertiges Gebäude',
    );
  });

  it('rejects a selected field from another colony', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(
      colony([{ fieldIndex: 2, buildingId: 800300005, isBuilding: false }]),
    );

    await expect(service.attackColony(7, 5, 99, 1)).rejects.toThrow(
      'Gewähltes Feld nicht gefunden',
    );
  });

  it('fires energy phalanx and consumes colony energy', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    const ship = attacker();
    const target = colony([
      {
        fieldIndex: 2,
        buildingId: 800300001,
        isActive: true,
        isBuilding: false,
      },
      {
        fieldIndex: 2,
        buildingId: 800300005,
        isActive: true,
        isBuilding: false,
      },
    ]);
    target.stats.shields = 0;
    shipRepo.findOne.mockResolvedValue(ship);
    colonyRepo.findOne.mockResolvedValue(target);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(ship.hull).toBe(250);
    expect(target.energy).toBe(75);
    expect(result.rounds[0].log).toContainEqual(
      expect.objectContaining({ action: 'ENERGY_PHALANX_HIT', value: 250 }),
    );
  });

  it('fires particle phalanx when torpedoes are configured and stored', async () => {
    const { service, shipRepo, colonyRepo, storageService } = createService();
    const ship = attacker();
    const target = colony([
      {
        fieldIndex: 2,
        buildingId: 800300007,
        isActive: true,
        isBuilding: false,
      },
    ]);
    target.stats.shields = 0;
    target.stats.torpedoTypeId = catalogTorpedo(81);
    shipRepo.findOne.mockResolvedValue(ship);
    colonyRepo.findOne.mockResolvedValue(target);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(storageService.lowerStorage).toHaveBeenCalledWith(target, 800000382, 1);
    expect(ship.hull).toBe(410);
    expect(target.energy).toBe(85);
    expect(result.rounds[0].log).toContainEqual(
      expect.objectContaining({ action: 'PARTICLE_PHALANX_HIT', value: 90 }),
    );
  });

  it('keeps the torpedo when the particle phalanx lacks energy', async () => {
    const { service, shipRepo, colonyRepo, storageService } = createService();
    const ship = attacker();
    const target = colony([
      { fieldIndex: 2, buildingId: 800300007, isActive: true, isBuilding: false },
    ]);
    target.stats.shields = 0;
    target.stats.torpedoTypeId = catalogTorpedo(81);
    target.energy = 1;
    shipRepo.findOne.mockResolvedValue(ship);
    colonyRepo.findOne.mockResolvedValue(target);

    await service.attackColony(7, 5, 2, 1);

    expect(storageService.lowerStorage).not.toHaveBeenCalled();
    expect(target.energy).toBe(1);
  });

  describe('orbital defense like STU AttackBuilding', () => {
    const phalanxColony = (buildingId: number, count: number) => {
      const target = colony(
        Array.from({ length: count }, (_, index) => ({
          fieldIndex: index === 0 ? 2 : 10 + index,
          buildingId,
          isActive: true,
          isBuilding: false,
          integrity: 100,
        })),
      );
      target.stats.shields = 0;
      return target;
    };
    const fleet = () => {
      const leader = { ...attacker(), fleetId: 70, fleet: { id: 70, leaderId: 7 }, operatingMode: 'NORMAL' };
      const wingman = {
        ...attacker(),
        id: 8,
        name: 'Habicht',
        fleetId: 70,
        operatingMode: 'NORMAL',
        shields: 100,
        runtimeSystems: { SHIELDS: { active: true, integrity: 100 } },
      };
      return { leader, wingman };
    };
    const texts = (result: any) => result.rounds[0].lines.map(({ text }: any) => text);

    it('fires once per active energy phalanx at a random ship, shields first', async () => {
      const { service, shipRepo, colonyRepo, random } = createService();
      const { leader, wingman } = fleet();
      const target = phalanxColony(catalogBuilding(100030100), 2);
      shipRepo.findOne.mockResolvedValue(leader);
      shipRepo.find.mockResolvedValue([leader, wingman]);
      colonyRepo.findOne.mockResolvedValue(target);
      random.integer.mockImplementation((_min: number, max: number) => max);

      const result = await service.attackColony(7, 5, 2, 1);

      expect(target.energy).toBe(50);
      expect(leader.hull).toBe(500);
      expect(wingman.shields).toBe(0);
      expect(wingman.hull).toBe(50);
      const lines = texts(result);
      expect(lines.filter((line: string) => line === 'Die Orbitale Ionenkanonen-Batterie feuert auf die Habicht')).toHaveLength(2);
      expect(lines).toEqual(expect.arrayContaining([
        '- Schildschaden: 100',
        '-- Schilde brechen zusammen!',
        '- Hüllenschaden: 200 - Status: 300',
        '- Hüllenschaden: 250 - Status: 50',
      ]));
    });

    it('spares a disabled RPG ship, which does not fire either (STU getActiveMembers)', async () => {
      const { service, shipRepo, colonyRepo, random } = createService();
      const { leader, wingman } = fleet();
      Object.assign(wingman, { rpgPlotId: 7, disabled: true });
      const target = phalanxColony(catalogBuilding(100030100), 2);
      shipRepo.findOne.mockResolvedValue(leader);
      shipRepo.find.mockResolvedValue([leader, wingman]);
      colonyRepo.findOne.mockResolvedValue(target);
      random.integer.mockImplementation((_min: number, max: number) => max);

      const result = await service.attackColony(7, 5, 2, 1);

      expect(wingman).toMatchObject({ shields: 100, hull: 500 });
      expect(texts(result).filter((line: string) => line.endsWith('auf die Falke'))).toHaveLength(2);
      expect(texts(result).some((line: string) => line.startsWith('Die Habicht'))).toBe(false);
    });

    it('stops firing once the attackers are defeated', async () => {
      const { service, shipRepo, colonyRepo, destructionService } = createService();
      const ship = attacker();
      const target = phalanxColony(catalogBuilding(100030100), 3);
      shipRepo.findOne.mockResolvedValue(ship);
      colonyRepo.findOne.mockResolvedValue(target);

      const result = await service.attackColony(7, 5, 2, 1);

      expect(target.energy).toBe(50);
      expect(texts(result)).toEqual(expect.arrayContaining(['- Hüllenschaden: 250', '-- Das Schiff wurde zerstört!']));
      expect(destructionService.destroyFromCombat).toHaveBeenCalledWith(7, { userId: 2, name: 'Neu-Hoth' });
    });

    it('fires once per active particle phalanx, each with a torpedo', async () => {
      const { service, shipRepo, colonyRepo, storageService } = createService();
      const ship = attacker();
      const target = phalanxColony(catalogBuilding(100040100), 2);
      target.stats.torpedoTypeId = catalogTorpedo(81);
      shipRepo.findOne.mockResolvedValue(ship);
      colonyRepo.findOne.mockResolvedValue(target);

      await service.attackColony(7, 5, 2, 1);

      expect(storageService.lowerStorage).toHaveBeenCalledTimes(2);
      expect(target.energy).toBe(70);
      expect(ship.hull).toBe(320);
    });
  });

  it('names the weapon a ship fires at the building like STU fireAtBuilding', async () => {
    const { service, shipRepo, colonyRepo, moduleRepo, gameData } = createService();
    const target = colony();
    target.stats.shields = 0;
    const torpedoShip = { ...attacker(), id: 8, name: 'Habicht', fleetId: 70, operatingMode: 'NORMAL', energy: 10, runtimeSystems: { SHORT_RANGE_SENSORS: { active: true, integrity: 100 }, TORPEDO_BANK: { active: true, integrity: 100 } } };
    const leader = { ...attacker(), fleetId: 70, fleet: { id: 70, leaderId: 7 }, operatingMode: 'NORMAL' };
    shipRepo.findOne.mockResolvedValue(leader);
    shipRepo.find.mockResolvedValue([leader, torpedoShip]);
    colonyRepo.findOne.mockResolvedValue(target);
    moduleRepo.find.mockImplementation(async ({ where }: any) =>
      where.spacecraftId === 7
        ? [{ spacecraftId: 7, category: 'WEAPONS', moduleType: 'Turbolaser', level: 1, integrity: 100, isActive: true }]
        : [{ spacecraftId: 8, category: 'PROJECTILE', moduleType: 'Torpedorampe', level: 1, integrity: 100, isActive: true, cooldown: 0 }],
    );
    moduleRepo.manager.findOneBy.mockResolvedValue({ torpedoTypeId: catalogTorpedo(81), amount: 3, isActive: true });

    const result = await service.attackColony(7, 5, 2, 1);

    expect(result.rounds[0].lines.map(({ text }: any) => text)).toEqual(expect.arrayContaining([
      'Die Falke feuert mit einem Turbolaser auf das Gebäude Schildgenerator auf Feld 2',
      'Die Habicht feuert einen Micro auf das Gebäude Schildgenerator auf Feld 2',
    ]));
    expect(gameData.getTorpedoType).toHaveBeenCalledWith(catalogTorpedo(81));
  });

  it('reduces projectile damage with anti-particle defense', async () => {
    const { service, shipRepo, colonyRepo, moduleRepo } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(
      colony([
        {
          fieldIndex: 2,
          buildingId: 800300001,
          isActive: true,
          isBuilding: false,
        },
        {
          fieldIndex: 2,
          buildingId: 800300009,
          isActive: true,
          isBuilding: false,
        },
      ]),
    );
    moduleRepo.find.mockResolvedValue([
      {
        spacecraftId: 7,
        category: 'PROJECTILE',
        level: 2,
        integrity: 100,
        isActive: true,
      },
    ]);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(result.colonyShields).toBe(200);
  });

  it('counts a colony attack as a combat, with the ship if it is destroyed', async () => {
    const { service, shipRepo, colonyRepo, statistics } = createService();
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(colony());

    await service.attackColony(7, 5, 2, 1);

    expect(statistics.countEvent).toHaveBeenCalledTimes(1);
    expect(statistics.countEvent).toHaveBeenCalledWith('combats');

    statistics.countEvent.mockClear();
    shipRepo.findOne.mockResolvedValue({ ...attacker(), hull: 0 });
    await service.attackColony(7, 5, 2, 1);

    expect(statistics.countEvent).toHaveBeenCalledWith('combats');
    expect(statistics.countEvent).toHaveBeenCalledWith('destroyed-ships', 1);
  });

  it('rejects attacks from ships outside colony orbit', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    shipRepo.findOne.mockResolvedValue({
      ...attacker(),
      locationId: 41,
      location: {
        id: 41,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 10, sx: 5, sy: 6 },
      },
    });
    colonyRepo.findOne.mockResolvedValue(colony());

    await expect(service.attackColony(7, 5, 2, 1)).rejects.toThrow(
      'Die Kolonie muss sich im selben Orbit befinden',
    );
  });

  it('uses the canonical system field for colony orbit', async () => {
    const { service, shipRepo, colonyRepo } = createService();
    shipRepo.findOne.mockResolvedValue({
      ...attacker(),
      location: {
        id: 40,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 10, sx: 4, sy: 6 },
      },
    });
    colonyRepo.findOne.mockResolvedValue({
      ...colony(),
      systemFieldId: 30,
      systemField: { id: 30, starSystemId: 10, sx: 4, sy: 6 },
    });

    await expect(service.attackColony(7, 5, 2, 1)).resolves.toMatchObject({
      defenderType: 'COLONY',
    });
  });

  it('sends the colony owner the fight log from the attacker in the colony folder', async () => {
    const { service, shipRepo, colonyRepo, moduleRepo, messaging, colonyEventService } = createService();
    const target = colony();
    target.stats.shields = 0;
    shipRepo.findOne.mockResolvedValue(attacker());
    colonyRepo.findOne.mockResolvedValue(target);
    moduleRepo.find.mockResolvedValue([
      { spacecraftId: 7, category: 'WEAPONS', level: 1, integrity: 100, isActive: true },
    ]);

    await service.attackColony(7, 5, 2, 1);

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      1,
      2,
      'Kampf in Sektor 4|6 (?-System), Kolonie Neu-Hoth\n' +
        'Die Orbitale Ionenkanonen-Batterie feuert auf die Falke\n' +
        '- Hüllenschaden: 250 - Status: 250\n' +
        'Die Falke feuert auf das Gebäude Schildgenerator auf Feld 2\n' +
        '- Gebäudeschaden: 10 - Status: 90',
      'COLONY',
    );
    expect(colonyEventService.createActionEvent).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Die Kolonie wurde von der Falke angegriffen.' }),
    );
  });

  describe('with a defending fleet', () => {
    const defender = (overrides: any = {}) => ({
      id: 30,
      name: 'Wache',
      userId: 3,
      status: 'IDLE',
      operatingMode: 'NORMAL',
      fleetId: 300,
      locationId: 40,
      location: attacker().location,
      hull: 800,
      ...overrides,
    });

    function setup(destroyed: number[]) {
      const fixture = createService();
      const ship = attacker();
      const target = colony();
      fixture.shipRepo.findOne.mockResolvedValue(ship);
      fixture.colonyRepo.findOne.mockResolvedValue(target);
      fixture.shipRepo.find.mockResolvedValue([
        ship,
        defender(),
        defender({ id: 31, name: 'Getarnt', runtimeSystems: { CLOAK: { active: true } } }),
      ]);
      fixture.orbitAssignmentRepo.find.mockResolvedValue([
        { colonyId: 5, fleetId: 300, spacecraftId: 30, mode: 'DEFEND' },
      ]);
      fixture.engine.resolveBattle.mockImplementation(async (attackers: any[], defenders: any[]): Promise<any> => ({
        rounds: [],
        winner: 'draw',
        destroyedShipIds: destroyed,
        attackerShipIds: attackers.map(({ ship }) => ship.id),
        defenderShipIds: defenders.map(({ ship }) => ship.id),
      }));
      fixture.reportFormatter.formatBattle.mockImplementation((result: any) => ({
        rounds: [{ number: 1, lines: [{ text: 'Die Wache feuert mit einem Phaser auf die Falke', sourceId: 30, targetId: 7 }] }],
        outcome: { winner: result.winner, destroyedShipIds: result.destroyedShipIds },
      }));
      return { ...fixture, ship, target };
    }

    it('fights the attacker first with its uncloaked ships and reports it as colony defense', async () => {
      const { service, engine, messaging } = setup([]);

      await service.attackColony(7, 5, 2, 1);

      expect(engine.resolveBattle).toHaveBeenCalledWith(
        [expect.objectContaining({ ship: expect.objectContaining({ id: 30 }) })],
        [expect.objectContaining({ ship: expect.objectContaining({ id: 7 }) })],
        'COLONY_DEFENSE',
      );
      const sector = ', Kampf in Sektor 4|6 (?-System)\nDie Wache feuert mit einem Phaser auf die Falke';
      expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
        1, 3, `Eigene Schiffe auf [b][color=orange]Kolonie-Verteidigung[/color][/b]${sector}`, 'SHIP', expect.anything(),
      );
      expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
        3, 1, `Fremde Schiffe auf [b][color=orange]Kolonie-Verteidigung[/color][/b]${sector}`, 'SHIP',
      );
      expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
        1,
        2,
        expect.stringContaining(
          'Kolonie Neu-Hoth\n[b][color=orange]Kolonie-Verteidigung[/color][/b] fremder Schiffe auf Feld 4|6, Angriff durchgeführt\n' +
            'Die Wache feuert mit einem Phaser auf die Falke\nDie Orbitale Ionenkanonen-Batterie feuert auf die Falke',
        ),
        'COLONY',
      );
    });

    it('spares the colony when the defenders destroy the attacker', async () => {
      const { service, colonyDamageService, colonyStatsRepo, target } = setup([7]);
      target.stats.shields = 0;

      const result = await service.attackColony(7, 5, 2, 1);

      expect(colonyDamageService.damageField).not.toHaveBeenCalled();
      expect(colonyStatsRepo.save).toHaveBeenCalledWith(expect.objectContaining({ shields: 0 }));
      expect(result).toMatchObject({ attackerDestroyed: true, winner: 'defender', damagedFields: [] });
    });
  });

  const ready = {
    energy: 10,
    runtimeSystems: {
      SHORT_RANGE_SENSORS: { active: true, integrity: 100 },
      WEAPONS: { active: true, integrity: 100 },
    },
  };
  const phaser = { category: 'WEAPONS', isActive: true, cooldown: 0, integrity: 100, level: 1 };

  it('attacks with the whole fleet behind its leader', async () => {
    const { service, shipRepo, colonyRepo, colonyDamageService, moduleRepo } = createService();
    const leader = { ...attacker(), fleetId: 70, fleet: { id: 70, leaderId: 7 }, operatingMode: 'NORMAL' };
    const wingman = { ...attacker(), ...ready, id: 8, name: 'Habicht', fleetId: 70, operatingMode: 'NORMAL' };
    const target = colony();
    target.stats.shields = 0;
    shipRepo.findOne.mockResolvedValue(leader);
    shipRepo.find.mockResolvedValue([leader, wingman]);
    colonyRepo.findOne.mockResolvedValue(target);
    moduleRepo.find.mockResolvedValue([{ ...phaser, spacecraftId: 8 }]);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(colonyDamageService.damageField).toHaveBeenCalledTimes(2);
    expect(result.summary).toBe('Angriff durchgeführt');
    expect(result.rounds[0].lines.map(({ text }: any) => text)).toContain(
      'Die Habicht feuert auf das Gebäude Schildgenerator auf Feld 2',
    );
  });

  it.each([
    ['without enough crew', { ...ready }, false],
    ['that cannot fire', { energy: 0, runtimeSystems: ready.runtimeSystems }, true],
  ])('leaves a fleet member %s out of the attack like STU getActiveMembers(true, true)', async (_label, state, crew) => {
    const { service, shipRepo, colonyRepo, colonyDamageService, moduleRepo, spacecraftCrewService } = createService();
    const leader = { ...attacker(), fleetId: 70, fleet: { id: 70, leaderId: 7 }, operatingMode: 'NORMAL' };
    const wingman = { ...attacker(), ...state, id: 8, name: 'Habicht', fleetId: 70, operatingMode: 'NORMAL' };
    const target = colony();
    target.stats.shields = 0;
    shipRepo.findOne.mockResolvedValue(leader);
    shipRepo.find.mockResolvedValue([leader, wingman]);
    colonyRepo.findOne.mockResolvedValue(target);
    moduleRepo.find.mockResolvedValue([{ ...phaser, spacecraftId: 8 }]);
    (spacecraftCrewService.hasEnoughCrew as jest.Mock).mockImplementation(async (ship: any) => ship.id !== 8 || crew);

    const result = await service.attackColony(7, 5, 2, 1);

    expect(colonyDamageService.damageField).toHaveBeenCalledTimes(1);
    expect(result.rounds[0].lines.map(({ text }: any) => text)).not.toContain(
      'Die Habicht feuert auf das Gebäude Schildgenerator auf Feld 2',
    );
  });
});

describe('CombatService attack', () => {
  it('rejects attacking a player in vacation mode', async () => {
    const { service, shipRepo, engine, interactionContext } = createService();
    const ship = (id: number, userId: number) => ({
      id,
      userId,
      status: SpacecraftStatus.IDLE,
      alertState: 'GREEN',
      operatingMode: 'NORMAL',
      fleetId: null,
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
    });
    shipRepo.findOne
      .mockResolvedValueOnce(ship(1, 1))
      .mockResolvedValueOnce(ship(2, 2));
    interactionContext.load.mockResolvedValue({
      targetOnVacation: true,
      sourceCloaked: false,
      targetCloaked: false,
    });

    await expect(service.attack(1, 2, 1)).rejects.toThrow(
      'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!',
    );
    expect(interactionContext.load).toHaveBeenCalledWith(1, 2, [
      'targetOnVacation',
      'sourceCloaked',
      'targetCloaked',
    ]);
    expect(engine.resolveBattle).not.toHaveBeenCalled();
  });

  it('rejects a disabled RPG ship (STU AttackTrackedShip)', async () => {
    const { service, shipRepo, engine } = createService();
    const ship = (id: number, userId: number) => ({
      id,
      userId,
      status: SpacecraftStatus.IDLE,
      operatingMode: 'NORMAL',
      fleetId: null,
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
    });
    shipRepo.findOne
      .mockResolvedValueOnce({ ...ship(1, 1), rpgPlotId: 7, disabled: true })
      .mockResolvedValueOnce(ship(2, 2));

    await expect(service.attack(1, 2, 1)).rejects.toThrow('Das Schiff ist kampfunfähig');
    expect(engine.resolveBattle).not.toHaveBeenCalled();
  });

  describe('party formation (STU AttackingBattleParty/AttackedBattleParty)', () => {
    const ship = (id: number, userId: number, overrides = {}) => ({
      id,
      userId,
      name: `Ship ${id}`,
      status: SpacecraftStatus.IDLE,
      alertState: 'GREEN',
      operatingMode: 'NORMAL',
      fleetId: null,
      dockedAtId: null,
      user: { id: userId, isNpc: false },
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
      ...overrides,
    });

    async function parties(attacker: any, target: any, nearby: any[]) {
      const { service, shipRepo, engine } = createService();
      shipRepo.findOne
        .mockResolvedValueOnce(attacker)
        .mockResolvedValueOnce(target);
      shipRepo.find.mockResolvedValue([attacker, target, ...nearby]);
      await service.attack(attacker.id, target.id, attacker.userId);
      const ids = (party: any[]) =>
        party.map(({ ship }: any) => ship.id).sort((a: number, b: number) => a - b);
      const [attackers, defenders] = engine.resolveBattle.mock.calls[0];
      return { attackers: ids(attackers), defenders: ids(defenders) };
    }

    it('takes the whole fleet when the leader attacks', async () => {
      const leader = ship(1, 1, { fleetId: 10, fleet: { id: 10, leaderId: 1 } });
      const result = await parties(leader, ship(3, 2), [
        ship(2, 1, { fleetId: 10 }),
      ]);
      expect(result.attackers).toEqual([1, 2]);
    });

    it('leaves disabled RPG fleet members out of both parties', async () => {
      const leader = ship(1, 1, { fleetId: 10, fleet: { id: 10, leaderId: 1 } });
      const target = ship(3, 2, { fleetId: 20 });
      const result = await parties(leader, target, [
        ship(2, 1, { fleetId: 10, rpgPlotId: 7, disabled: true }),
        ship(4, 2, { fleetId: 20, rpgPlotId: 7, disabled: true }),
      ]);
      expect(result).toEqual({ attackers: [1], defenders: [3] });
    });

    it('lets a plain fleet member attack alone', async () => {
      const member = ship(2, 1, { fleetId: 10, fleet: { id: 10, leaderId: 1 } });
      const result = await parties(member, ship(3, 2), [
        ship(1, 1, { fleetId: 10 }),
      ]);
      expect(result.attackers).toEqual([2]);
    });

    it('defends with uncloaked fleet members only, not other alerted ships', async () => {
      const result = await parties(ship(1, 1), ship(3, 2, { fleetId: 20 }), [
        ship(4, 2, { fleetId: 20 }),
        ship(5, 2, {
          fleetId: 20,
          runtimeSystems: { CLOAK: { active: true, integrity: 100, cooldown: 0 } },
        }),
        ship(6, 2, { alertState: 'RED' }),
        ship(7, 2, { alertState: 'YELLOW' }),
      ]);
      expect(result.defenders).toEqual([3, 4]);
    });

    it('adds the station the target is docked at', async () => {
      const result = await parties(ship(1, 1), ship(3, 2, { dockedAtId: 8 }), [
        ship(8, 9, { kind: 'STATION' }),
      ]);
      expect(result.defenders).toEqual([3, 8]);
    });

    it('leaves NPC stations out of the defence', async () => {
      const result = await parties(ship(1, 1), ship(3, 2, { dockedAtId: 8 }), [
        ship(8, 9, { kind: 'STATION', user: { id: 9, isNpc: true } }),
      ]);
      expect(result.defenders).toEqual([3]);
    });
  });

  it('uses matching canonical location IDs', async () => {
    const { service, shipRepo } = createService();
    const attacker = {
      id: 1,
      userId: 1,
      status: SpacecraftStatus.IDLE,
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
    };
    const defender = {
      id: 2,
      userId: 2,
      status: SpacecraftStatus.IDLE,
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
    };
    shipRepo.findOne
      .mockResolvedValueOnce(attacker)
      .mockResolvedValueOnce(defender);

    await expect(service.attack(1, 2, 1)).resolves.toBeDefined();
  });

  describe('statistics', () => {
    const ship = (id: number, userId: number) => ({
      id,
      userId,
      status: SpacecraftStatus.IDLE,
      locationId: 42,
      location: { id: 42, kind: 'GALAXY_FIELD' },
    });

    async function fight(outcome: {
      attackerDestroyed: boolean;
      defenderDestroyed: boolean;
    }) {
      const env = createService();
      env.engine.resolveBattle.mockResolvedValueOnce({
        rounds: [],
        winner: 'attacker',
        destroyedShipIds: [
          ...(outcome.attackerDestroyed ? [1] : []),
          ...(outcome.defenderDestroyed ? [2] : []),
        ],
        attackerShipIds: [1],
        defenderShipIds: [2],
      } as any);
      env.shipRepo.findOne
        .mockResolvedValueOnce(ship(1, 1))
        .mockResolvedValueOnce(ship(2, 2));
      return env;
    }

    it('counts a finished combat once and each destroyed ship', async () => {
      const { service, statistics } = await fight({
        attackerDestroyed: true,
        defenderDestroyed: true,
      });

      await service.attack(1, 2, 1);

      expect(statistics.countEvent).toHaveBeenCalledTimes(2);
      expect(statistics.countEvent).toHaveBeenCalledWith('combats');
      expect(statistics.countEvent).toHaveBeenCalledWith('destroyed-ships', 2);
    });

    // Attacker 1 (user 1) in the Corell system hits ship 2 (user 2) docked at station 3 (user 3).
    function dockedFight(lines: any[], destroyedShipIds: number[] = []) {
      const env = createService();
      const field = { id: 42, kind: 'SYSTEM_FIELD', systemField: { sx: 3, sy: 4, starSystem: { name: 'Corell' } } };
      const target = { ...ship(2, 2), kind: 'SHIP', dockedAtId: 3, location: field };
      const station = { ...ship(3, 3), kind: 'STATION', user: { isNpc: false }, location: field };
      env.shipRepo.findOne.mockResolvedValueOnce({ ...ship(1, 1), location: field }).mockResolvedValueOnce(target);
      env.shipRepo.find.mockResolvedValueOnce([target, station]);
      env.engine.resolveBattle.mockResolvedValueOnce({
        rounds: [],
        winner: 'attacker',
        destroyedShipIds,
        attackerShipIds: [1],
        defenderShipIds: [2, 3],
      } as any);
      env.reportFormatter.formatBattle.mockReturnValueOnce({
        rounds: [{ number: 1, lines }],
        outcome: { winner: 'attacker', destroyedShipIds },
      });
      return env;
    }
    const prep = [{ text: 'Aktionen der Station', sourceId: 3 }, { text: 'Die Schilde wurden aktiviert', sourceId: 3 }];
    const hitShip = [{ text: 'Die A feuert mit einem Phaser auf die B', sourceId: 1, targetId: 2 }, { text: '- Hüllenschaden: 5', sourceId: 2 }];
    const stationShoots = [
      { text: 'Die Station feuert mit einem Phaser auf die A', sourceId: 3, targetId: 1 },
      { text: 'Die A wurde verfehlt', sourceId: 3, targetId: 1 },
    ];
    const hitStation = [{ text: 'Die A feuert mit einem Phaser auf die Station', sourceId: 1, targetId: 3 }];
    const text = (lines: any[]) => lines.map((line) => line.text).join('\n');

    it('sends each player that was shot at only their own lines, in the attacker name', async () => {
      const env = dockedFight([...prep, ...hitShip, ...stationShoots, ...hitStation]);

      await env.service.attack(1, 2, 1);

      expect(env.messaging.sendFromPlayer.mock.calls).toEqual([
        [1, 2, `Kampf in Sektor 3|4 (Corell-System)\n\n${text([...prep, ...hitShip])}`, 'SHIP', { kind: 'SPACECRAFT', id: 2 }],
        [1, 3, `Kampf in Sektor 3|4 (Corell-System)\n\n${text([...prep, ...stationShoots, ...hitStation])}`, 'SHIP', { kind: 'SPACECRAFT', id: 3 }],
      ]);
      expect(env.messaging.sendSystem).not.toHaveBeenCalled();
    });

    it('sends nothing to a defender that was not shot at', async () => {
      const env = dockedFight([...prep, ...hitShip, ...stationShoots]);

      await env.service.attack(1, 2, 1);

      expect(env.messaging.sendFromPlayer.mock.calls.map((call: any[]) => call[1])).toEqual([2]);
    });

    it('sends no message for a fight without shots', async () => {
      const env = dockedFight(prep);

      await env.service.attack(1, 2, 1);

      expect(env.messaging.sendFromPlayer).not.toHaveBeenCalled();
    });

    it('links no destroyed ship', async () => {
      const env = dockedFight(hitShip, [2]);

      await env.service.attack(1, 2, 1);

      expect(env.messaging.sendFromPlayer).toHaveBeenCalledWith(1, 2, expect.any(String), 'SHIP', undefined);
    });

    it('counts no destroyed ships when both survive', async () => {
      const { service, statistics } = await fight({
        attackerDestroyed: false,
        defenderDestroyed: false,
      });

      await service.attack(1, 2, 1);

      expect(statistics.countEvent).toHaveBeenCalledTimes(1);
      expect(statistics.countEvent).toHaveBeenCalledWith('combats');
    });

    it('counts nothing when the combat fails midway', async () => {
      const { service, statistics, engine } = await fight({
        attackerDestroyed: false,
        defenderDestroyed: true,
      });
      engine.resolveBattle.mockReset();
      engine.resolveBattle.mockRejectedValueOnce(new Error('boom'));

      await expect(service.attack(1, 2, 1)).rejects.toThrow('boom');

      expect(statistics.countEvent).not.toHaveBeenCalled();
    });

    it('counts nothing when the attack is rejected', async () => {
      const { service, statistics, shipRepo } = createService();
      shipRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.attack(1, 2, 1)).rejects.toThrow();

      expect(statistics.countEvent).not.toHaveBeenCalled();
    });
  });
});
