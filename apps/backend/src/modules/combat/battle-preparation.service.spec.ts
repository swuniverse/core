jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  AlertState: { GREEN: 'GREEN', YELLOW: 'YELLOW', RED: 'RED' },
  SpacecraftOperatingMode: { NORMAL: 'NORMAL' },
  SpacecraftStatus: {
    DESTROYED: 'DESTROYED',
    IDLE: 'IDLE',
    IN_COMBAT: 'IN_COMBAT',
  },
}));
jest.mock('../spacecraft/spacecraft-repair.service', () => ({
  SpacecraftRepairService: class SpacecraftRepairService {},
}));
jest.mock('../spacecraft/spacecraft-crew.service', () => ({
  SpacecraftCrewService: class SpacecraftCrewService {},
}));
jest.mock('../spacecraft/spacecraft-torpedo.service', () => ({
  SpacecraftTorpedoService: class SpacecraftTorpedoService {},
}));
jest.mock('../spacecraft/entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../colony/entities/colony-storage.entity', () => ({
  ColonyStorage: class ColonyStorage {},
}));
jest.mock('../spacecraft/entities/cargo-item.entity', () => ({
  CargoItem: class CargoItem {},
}));
jest.mock('../anomaly/entities/anomaly.entity', () => ({
  Anomaly: class Anomaly {},
}));
jest.mock('../colony/entities/colony-ship-build-queue.entity', () => ({
  ColonyShipBuildQueue: class ColonyShipBuildQueue {},
  ColonyShipBuildQueueMode: {
    BUILD: 'BUILD',
    REPAIR: 'REPAIR',
    RETROFIT: 'RETROFIT',
  },
  ColonyShipBuildQueueStatus: {
    QUEUED: 'QUEUED',
    PAUSED: 'PAUSED',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED',
  },
}));
import { FindOperator } from 'typeorm';
import { BattlePreparationService } from './battle-preparation.service';
import { CombatCause } from './combat-cause';
import { CombatEngine, CombatAction } from './combat.engine';
import { SpacecraftAlertService } from '../spacecraft/spacecraft-alert.service';
import { SpacecraftRuntimeStateService } from '../spacecraft/spacecraft-runtime-state.service';

function member(id: number, alertState = 'YELLOW'): any {
  return {
    ship: {
      id,
      userId: id,
      name: `Schiff ${id}`,
      kind: 'SHIP',
      alertState,
      locationId: 5,
      location: { kind: 'GALAXY_FIELD', galaxyField: {} },
      hull: 1000,
      hullMax: 1000,
      shields: 50,
      shieldsMax: 50,
      energy: 20,
      crew: 2,
      crewRequired: 2,
      status: 'IDLE',
      dockedAtId: 9,
      runtimeSystems: {
        WARPDRIVE: { active: true, cooldown: 0, integrity: 100 },
        CLOAK: { active: true, cooldown: 0, integrity: 100 },
      },
    },
    modules: [
      ['COMPUTER', 'Computer'],
      ['EPS', 'Energieverteiler'],
      ['SHIELDS', 'Schilde'],
      ['SENSORS', 'Sensoren'],
      ['WEAPONS', 'Laser'],
      ['PROJECTILE', 'Torpedobank'],
      ['HYPERDRIVE', 'Antrieb'],
      ['SPECIAL', 'Tarnvorrichtung'],
    ].map(([category, moduleType]) => ({
      spacecraftId: id,
      category,
      moduleType,
      integrity: 100,
      cooldown: 0,
      isActive: true,
      level: 1,
    })),
  };
}
function matches(row: any, where: any): boolean {
  return Object.entries(where).every(([key, value]) =>
    value instanceof FindOperator
      ? value.type === 'in'
        ? value.value.includes(row[key])
        : value.type === 'moreThan'
          ? row[key] > value.value
          : false
      : row[key] === value,
  );
}
function fixture(members = [member(1), member(2)]) {
  let rows: Record<string, any[]> = {
    Spacecraft: structuredClone(members.map((entry) => entry.ship)),
    Colony: [{ userId: 1 }, { userId: 2 }],
    SpacecraftTorpedoStorage: members.map(({ ship }) => ({ spacecraftId: ship.id, isActive: true, amount: 1 })),
    Anomaly: [],
    ColonyShipBuildQueue: [],
    ColonyStorage: [],
    CargoItem: [],
    ShipClassDef: [{ id: 99, category: 'ESCAPE_POD' }],
  };
  const manager: any = {
    find: jest.fn(async (entity, options) =>
      (rows[entity.name] ?? []).filter((row) => matches(row, options.where)),
    ),
    findOne: jest.fn(
      async (entity, options) =>
        rows[entity.name].find((row) => matches(row, options.where)) ?? null,
    ),
    exists: jest.fn(async (entity, options) =>
      rows[entity.name].some((row) => matches(row, options.where)),
    ),
    create: (entity: any, value: any) => Object.assign(new entity(), value),
    save: jest.fn(async (entity, value) => {
      const collection = rows[entity.name];
      const index = collection.findIndex(
        (row) => row.id === value.id && value.id != null,
      );
      if (index >= 0) collection[index] = structuredClone(value);
      else {
        value.id ??= collection.length + 1;
        collection.push(structuredClone(value));
      }
      return value;
    }),
  };
  const db = {
    manager,
    transaction: async (work: any) => {
      const before = structuredClone(rows);
      try {
        return await work(manager);
      } catch (error) {
        rows = before;
        throw error;
      }
    },
  };
  const repairs = { cancelTasks: jest.fn(async () => []) };
  const crew = {
    hasEnoughCrew: jest.fn(async (ship) => ship.crew >= ship.crewRequired),
  };
  const service = new BattlePreparationService(
    db as any,
    repairs as any,
    crew as any,
    new SpacecraftAlertService(new SpacecraftRuntimeStateService()),
  );
  return { service, manager, repairs, crew, rows: () => rows, members };
}

describe('BattlePreparationService FightLib ready', () => {
  it('skips escape pods known only by their ship class id (STU FightLib::ready)', async () => {
    const pod = member(2);
    pod.ship.shipClassId = 99;
    const f = fixture([member(1), pod]);
    await f.service.prepare([f.members[0]], [pod], CombatCause.SHIP_FIGHT);
    const locked = f.manager.find.mock.calls.find(
      ([entity]: any[]) => entity.name === 'Spacecraft',
    );
    expect(locked[1].where.id.value).toEqual([1]);
    expect(pod.ship.runtimeSystems.WARPDRIVE.active).toBe(true);
    expect(pod.ship.dockedAtId).toBe(9);
  });
  it('prepares both parties before any fire, cancels/refunds tasks and retains red alert after combat', async () => {
    const f = fixture([member(1, 'YELLOW'), member(2, 'RED')]);
    f.repairs.cancelTasks.mockResolvedValue([
      { userId: 1, name: 'Schiff 1' },
    ] as never);
    const log = await f.service.prepare(
      [f.members[0]],
      [f.members[1]],
      CombatCause.SHIP_FIGHT,
    );
    for (const participant of f.members) {
      expect(participant.ship.dockedAtId).toBeNull();
      expect(participant.ship.runtimeSystems.WARPDRIVE.active).toBe(false);
      expect(participant.ship.runtimeSystems.CLOAK.active).toBe(false);
      for (const key of ['SHIELDS', 'SHORT_RANGE_SENSORS', 'WEAPONS'])
        expect(participant.ship.runtimeSystems[key].active).toBe(true);
    }
    expect(f.members[0].ship.runtimeSystems.TORPEDO_BANK.active).toBe(false);
    expect(f.members[1].ship.runtimeSystems.TORPEDO_BANK.active).toBe(true);
    expect(f.members.map((entry) => entry.ship.energy)).toEqual([17, 16]);
    expect(f.repairs.cancelTasks).toHaveBeenCalledWith(f.manager, [1], true);
    expect(f.repairs.cancelTasks).toHaveBeenCalledWith(f.manager, [2], true);
    expect(
      log.every((entry) => entry.action === CombatAction.PREPARATION),
    ).toBe(true);
    const formulas: any = {
      damage: {
        level_scaling: 0,
        base_multiplier: 1,
        variance_min: 1,
        variance_max: 1,
        crit_chance: 0,
      },
      hit_chance: { base: 1, min: 0, max: 1, speed_modifier: 0 },
      ship_class_modifiers: {},
      ion_effects: { disable_chance: 0 },
    };
    const engine = new CombatEngine(
      {
        getCombatFormulas: () => formulas,
        getAllModules: () => [
          { name: 'Laser', secret: { baseDamage: 1 }, public: {} },
        ],
      } as any,
      { consumeForAttack: async () => null } as any,
      { next: () => 0.5 },
    );
    await engine.resolveBattle([f.members[0]], [f.members[1]]);
    expect(f.members.map((entry) => entry.ship.alertState)).toEqual([
      'YELLOW',
      'RED',
    ]);
  });

  it('GREEN follows the STU early return: raises to yellow but does not activate combat systems yet', async () => {
    const f = fixture([member(1, 'GREEN')]);
    const log = await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
    expect(f.members[0].ship.alertState).toBe('YELLOW');
    expect(f.members[0].ship.energy).toBe(19);
    expect(f.members[0].ship.runtimeSystems.SHIELDS.active).toBe(false);
    expect(log).toContainEqual(
      expect.objectContaining({
        detail: 'Erhöhung der Alarmstufe wurde durchgeführt, Grün -> Gelb',
      }),
    );
  });

  it.each(['crew', 'computer'])(
    'stays silent like STU FightLib when the %s is not ready',
    async (reason) => {
      const f = fixture([member(1, 'YELLOW')]);
      if (reason === 'crew') f.crew.hasEnoughCrew.mockResolvedValue(false);
      else
        f.rows().Spacecraft[0].runtimeSystems.COMPUTER = {
          active: false,
          integrity: 100,
          cooldown: 0,
        };
      const log = await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
      expect(log.map((entry) => entry.detail)).not.toContainEqual(
        expect.stringMatching(/Alarmreaktion|bereits aktiviert|Alarmstufe auf/),
      );
      expect(f.members[0].ship.runtimeSystems.SHIELDS.active).toBe(false);
    },
  );

  it.each([CombatCause.ACTIVATE_TRACTOR, CombatCause.BOARD_SHIP])(
    'leaves defenders completely unprepared for %s',
    async (cause) => {
      const f = fixture();
      const original = structuredClone(f.members[1].ship);
      await f.service.prepare([f.members[0]], [f.members[1]], cause);
      expect(f.members[1].ship).toEqual(original);
      expect(f.rows().Spacecraft[1]).toEqual(original);
      expect(f.repairs.cancelTasks).toHaveBeenCalledTimes(1);
    },
  );

  it('cancels queued/paused repairs and retrofits once, preserves build/completed jobs and refunds their actual source', async () => {
    const f = fixture([member(1)]);
    f.rows().ColonyShipBuildQueue.push(
      { id: 1, spacecraftId: 1, mode: 'REPAIR', status: 'QUEUED' },
      {
        id: 2,
        spacecraftId: 1,
        mode: 'RETROFIT',
        status: 'PAUSED',
        colonyId: 10,
        retrofitSnapshot: { consumedModuleCommodityIds: [800000374, 800000374] },
      },
      {
        id: 3,
        spacecraftId: 1,
        mode: 'RETROFIT',
        status: 'QUEUED',
        stationId: 20,
        retrofitSnapshot: { consumedModuleCommodityIds: [800000381] },
      },
      { id: 4, spacecraftId: 1, mode: 'BUILD', status: 'QUEUED' },
      {
        id: 5,
        spacecraftId: 1,
        mode: 'RETROFIT',
        status: 'COMPLETED',
        colonyId: 10,
        retrofitSnapshot: { consumedModuleCommodityIds: [800000374] },
      },
    );
    f.rows().ColonyStorage.push({
      id: 1,
      colonyId: 10,
      commodityId: 800000374,
      amount: 5,
    });
    await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
    expect(f.rows().ColonyShipBuildQueue.map((row) => row.status)).toEqual([
      'CANCELLED',
      'CANCELLED',
      'CANCELLED',
      'QUEUED',
      'COMPLETED',
    ]);
    expect(f.rows().ColonyStorage[0].amount).toBe(7);
    expect(f.rows().CargoItem[0]).toMatchObject({
      spacecraftId: 20,
      commodityId: 800000381,
      amount: 1,
    });
    await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
    expect(f.rows().ColonyStorage[0].amount).toBe(7);
    expect(f.rows().CargoItem[0].amount).toBe(1);
  });

  it('rolls back cancellation/refunds and does not mutate caller snapshots if readiness persistence fails', async () => {
    const f = fixture([member(1)]);
    f.rows().ColonyShipBuildQueue.push({
      id: 1,
      spacecraftId: 1,
      mode: 'RETROFIT',
      status: 'QUEUED',
      colonyId: 10,
      retrofitSnapshot: { consumedModuleCommodityIds: [800000374] },
    });
    const before = structuredClone(f.rows());
    const original = structuredClone(f.members[0].ship);
    f.manager.save.mockImplementation(async (entity: any) => {
      if (entity.name === 'Spacecraft') throw new Error('save failed');
    });
    await expect(
      f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT),
    ).rejects.toThrow('save failed');
    expect(f.rows()).toEqual(before);
    expect(f.members[0].ship).toEqual(original);
  });

  it('writes exactly the STU FightLib/AlertLevelBasedReaction lines, nothing for silent cancellations', async () => {
    const f = fixture([member(1, 'YELLOW'), member(2, 'RED')]);
    f.repairs.cancelTasks.mockResolvedValue([{ userId: 1 }] as never);
    const log = await f.service.prepare(
      [f.members[0]],
      [f.members[1]],
      CombatCause.SHIP_FIGHT,
    );
    const lines = (id: number) =>
      log.filter((entry) => entry.sourceId === id).map((entry) => entry.detail);
    expect(lines(1)).toEqual([
      'Das Schiff hat abgedockt',
      'Die Schilde wurden aktiviert',
      'Die Nahbereichssensoren wurden aktiviert',
      'Die Energiewaffe wurde aktiviert',
    ]);
    expect(lines(2)).toEqual([
      'Das Schiff hat abgedockt',
      'Die Schilde wurden aktiviert',
      'Die Nahbereichssensoren wurden aktiviert',
      'Die Energiewaffe wurde aktiviert',
      'Der Torpedowerfer wurde aktiviert',
    ]);
  });

  it('undocks defenders only when the defending party is active (STU isUndockingMandatory)', async () => {
    const attacker = member(1);
    const defender = member(2);
    defender.ship.crew = 0;
    const f = fixture([attacker, defender]);
    const log = await f.service.prepare([attacker], [defender], CombatCause.SHIP_FIGHT);
    expect(attacker.ship.dockedAtId).toBeNull();
    expect(defender.ship.dockedAtId).toBe(9);
    expect(log.filter((entry) => entry.sourceId === 2)).toEqual([]);
  });

  it.each([
    ['eps', 'Nicht genügend Energie vorhanden um auf Alarm-Gelb zu wechseln'],
    ['held', 'Die Schilde konnten wegen aktiviertem Traktorstrahl nicht aktiviert werden'],
    ['tractoring', 'Die Schilde konnten wegen aktiviertem Traktorstrahl nicht aktiviert werden'],
  ])('reports the %s readiness failure with the STU text', async (reason, text) => {
    const f = fixture([member(1, reason === 'eps' ? 'GREEN' : 'YELLOW')]);
    if (reason === 'eps') f.rows().Spacecraft[0].energy = 0;
    if (reason === 'held')
      f.rows().Spacecraft.push({ id: 9, tractoredShipId: 1 });
    if (reason === 'tractoring') f.rows().Spacecraft[0].tractoredShipId = 7;
    const log = await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
    expect(log).toContainEqual(
      expect.objectContaining({ sourceId: 1, detail: text }),
    );
    expect(f.members[0].ship.runtimeSystems.SHIELDS.active).toBe(false);
  });

  it('stays silent like STU when an anomaly blocks the shields', async () => {
    const f = fixture([member(1)]);
    f.rows().Anomaly.push({
      locationId: 5,
      remainingTicks: 1,
      type: { key: 'ION_STORM' },
    });
    const log = await f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT);
    expect(f.members[0].ship.runtimeSystems.SHIELDS.active).toBe(false);
    expect(log.map((entry) => entry.detail)).not.toContainEqual(
      expect.stringMatching(/Schilde/),
    );
  });

  it('rejects a ship that left the sector before cancelling any work', async () => {
    const f = fixture([member(1)]);
    f.rows().Spacecraft[0].locationId = 6;
    await expect(
      f.service.prepare(f.members, [], CombatCause.SHIP_FIGHT),
    ).rejects.toThrow('Kampfsektor verlassen');
    expect(f.repairs.cancelTasks).not.toHaveBeenCalled();
  });
});
