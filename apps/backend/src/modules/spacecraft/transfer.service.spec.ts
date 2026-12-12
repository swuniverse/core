jest.mock('./crew-positions', () => ({ ...jest.requireActual('./crew-positions'), staffCrewPositions: jest.fn() }));
jest.mock('./spacecraft-crew-shutdown', () => ({ shutdownSystemsBelowMinimumCrew: jest.fn() }));
jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../faction/entities/faction.entity', () => ({
  FactionEntity: class FactionEntity {},
}));
jest.mock('../starmap/entities/star-system.entity', () => ({
  StarSystem: class StarSystem {},
}));
jest.mock('../starmap/entities/celestial-object.entity', () => ({
  CelestialObject: class CelestialObject {},
}));
jest.mock('../starmap/entities/layer.entity', () => ({
  Layer: class Layer {},
}));
jest.mock('./entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('./entities/fleet.entity', () => ({ Fleet: class Fleet {} }));
jest.mock('../colony/entities/colony-storage.entity', () => ({
  ColonyStorage: class ColonyStorage {},
}));
jest.mock('../colony/entities/crew-assignment.entity', () => ({
  CrewAssignment: class CrewAssignment {},
}));
jest.mock('../colony/colony-crew.service', () => ({
  ColonyCrewService: class ColonyCrewService {},
}));
jest.mock('./ship-colony-context.service', () => ({
  ShipColonyContextService: class ShipColonyContextService {},
}));
jest.mock('./spacecraft-torpedo.service', () => ({
  SpacecraftTorpedoService: class SpacecraftTorpedoService {},
}));

import { BadRequestException } from '@nestjs/common';
import { Spacecraft } from './entities/spacecraft.entity';
import { SpacecraftTorpedoStorage } from './entities/spacecraft-torpedo-storage.entity';
import { SpacecraftWreck } from './entities/spacecraft-wreck.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { TransferService } from './transfer.service';
import {
  NoPersonalContactStatusPort,
  RelationshipResolverService,
} from '../alliance/relationship-resolver.service';
import { InMemoryAllianceStore } from '../alliance/testing/in-memory-alliance.store';
import { playerParty } from '../alliance/diplomacy-party';
import { AllianceRelationshipType, AllianceRole } from '@swuniverse/shared';
import { withHold } from './testing/fake-hold';

const relationship = (status: 'FRIEND' | 'ENEMY' | 'NEUTRAL') => ({
  status,
  isFriend: status === 'FRIEND',
  isEnemy: status === 'ENEMY',
  mayReactAutomatically: status === 'ENEMY',
  mayTransferSafely: status === 'FRIEND',
  mayProvisionProtectedShip: status === 'FRIEND',
  mayShareLivePosition: false,
});

function cargoTransfer(
  status: 'FRIEND' | 'ENEMY' | 'NEUTRAL',
  resolver?: RelationshipResolverService,
  targetShieldsActive = false,
  { docked = false, ionStorm = false } = {},
) {
  const sourceShip = {
    id: 1,
    userId: 10,
    status: 'IDLE',
    runtimeSystems: {},
    dockedAtId: docked ? 2 : null,
    energy: 10,
    cargoMax: 10,
    locationId: 20,
    location: { id: 20, kind: 'GALAXY_FIELD' },
  };
  const targetShip = {
    id: 2,
    userId: 11,
    status: 'IDLE',
    runtimeSystems: targetShieldsActive ? { SHIELDS: { active: true } } : {},
    cargoMax: 10,
    locationId: 20,
    location: { id: 20, kind: 'GALAXY_FIELD' },
  };
  const sourceCargo = { spacecraftId: 1, commodityId: 3, amount: 2 };
  const targetCargo = { spacecraftId: 2, commodityId: 3, amount: 0 };
  const manager = {
    getRepository: jest.fn((entity) =>
      entity === Spacecraft
        ? { find: jest.fn().mockResolvedValue([sourceShip, targetShip]) }
        : {},
    ),
    save: jest.fn(),
  };
  withHold(manager, () => [sourceCargo, targetCargo]);
  const dataSource = {
    transaction: jest.fn(async (work) => work(manager)),
  };
  const chargeEnergy = jest.fn().mockReturnValue(1);
  const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
  const service = new TransferService(
    {} as never,
    { chargeEnergy } as never,
    dataSource as never,
    {} as never,
    {} as never,
    {
      getCommodity: jest.fn().mockReturnValue({
        isBeamable: true,
        bound: false,
      }),
    } as never,
    (resolver ?? {
      resolve: jest.fn().mockResolvedValue(relationship(status)),
    }) as never,
    { load: jest.fn().mockResolvedValue({ targetOnVacation: false }) } as never,
    {
      findAtLocation: jest
        .fn()
        .mockResolvedValue(ionStorm ? [{ type: 'ION_STORM' }] : []),
    } as never,
    undefined,
    undefined,
    crewEnhancement as never,
  );

  return { service, targetCargo, chargeEnergy, crewEnhancement, manager };
}

describe('TransferService ship transfers', () => {
  it('offers protected provisioning, but not crew transfer, to a friend', async () => {
    const sourceShip = {
      id: 1,
      userId: 10,
      status: 'IDLE',
      runtimeSystems: {},
      cargoMax: 10,
      crewMax: 10,
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const targetShip = {
      id: 2,
      userId: 11,
      status: 'IDLE',
      runtimeSystems: { SHIELDS: { active: true } },
      cargoMax: 10,
      crewMax: 10,
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const spacecraftRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(sourceShip)
        .mockResolvedValueOnce(targetShip),
    };
    const dataSource = {
      manager: { sum: async () => 0 },
      getRepository: jest.fn((entity) =>
        entity === Spacecraft
          ? spacecraftRepo
          : {
              count: jest.fn().mockResolvedValue(0),
              findOneBy: jest.fn().mockResolvedValue(null),
            },
      ),
    };
    const cargoRepo = {
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ total: '0' }),
      })),
    };
    const service = new TransferService(
      cargoRepo as never,
      {} as never,
      dataSource as never,
      {} as never,
      {} as never,
      { getCommodity: jest.fn() } as never,
      {
        resolve: jest.fn().mockResolvedValue({
          ...relationship('FRIEND'),
          mayTransferSafely: false,
          mayProvisionProtectedShip: true,
        }),
      } as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    const quote = await service.getShipTransferQuote(1, 10, 2);

    expect(quote.available).toBe(true);
    expect(quote.crewTransferAvailable).toBe(true);
    expect(quote.torpedoTransferAvailable).toBe(true);
  });

  it.each([
    ['FRIEND', true],
    ['NEUTRAL', false],
    ['ENEMY', false],
  ] as const)(
    'reports ship transfers as available only for friends (%s)',
    async (status, expectedAvailable) => {
      const sourceShip = {
        id: 1,
        userId: 10,
        status: 'IDLE',
        runtimeSystems: {},
        cargoMax: 10,
        crewMax: 10,
        locationId: 20,
        location: { id: 20, kind: 'GALAXY_FIELD' },
      };
      const targetShip = {
        id: 2,
        userId: 11,
        status: 'IDLE',
        runtimeSystems: {},
        cargoMax: 10,
        crewMax: 10,
        locationId: 20,
        location: { id: 20, kind: 'GALAXY_FIELD' },
      };
      const count = jest.fn().mockResolvedValue(0);
      const spacecraftRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(sourceShip)
          .mockResolvedValueOnce(targetShip),
      };
      const dataSource = {
        manager: { sum: async () => 0 },
        getRepository: jest.fn((entity) =>
          entity === Spacecraft
            ? spacecraftRepo
            : { count, findOneBy: jest.fn().mockResolvedValue(null) },
        ),
      };
      const cargoRepo = {
        find: jest.fn().mockResolvedValue([]),
        createQueryBuilder: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getRawOne: jest.fn().mockResolvedValue({ total: '0' }),
        })),
      };
      const service = new TransferService(
        cargoRepo as never,
        {} as never,
        dataSource as never,
        {} as never,
        {} as never,
        { getCommodity: jest.fn() } as never,
        {
          resolve: jest.fn().mockResolvedValue(relationship(status)),
        } as never,
        {
          load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
        } as never,
      );

      const quote = await service.getShipTransferQuote(1, 10, 2);

      expect(quote.available).toBe(expectedAvailable);
      expect(quote.crewTransferAvailable).toBe(expectedAvailable);
      expect(quote.torpedoTransferAvailable).toBe(expectedAvailable);
    },
  );
  it('beams between a station and its docked ship without energy', async () => {
    const { service, targetCargo, chargeEnergy } = cargoTransfer(
      'FRIEND',
      undefined,
      false,
      { docked: true },
    );

    const result = await service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');

    expect(chargeEnergy).not.toHaveBeenCalled();
    expect(targetCargo.amount).toBe(1);
    expect(result.message).toContain('(Energieverbrauch: 0)');
  });

  it('charges energy for a transfer between undocked ships', async () => {
    const { service, chargeEnergy } = cargoTransfer('FRIEND');

    const result = await service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');

    expect(chargeEnergy).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 1);
    expect(result.message).toContain('(Energieverbrauch: 1)');
  });

  it('trains the technical crew of the beaming ship, but not for a dock transfer (STU BEAM_COMMODITIES)', async () => {
    const beamed = cargoTransfer('FRIEND');
    await beamed.service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');
    expect(beamed.crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(1, 'BEAM_COMMODITIES', beamed.manager);

    const docked = cargoTransfer('FRIEND', undefined, false, { docked: true });
    await docked.service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');
    expect(docked.crewEnhancement.enhanceSpacecraft).not.toHaveBeenCalled();
  });

  it('blocks beaming in an ion storm unless docked', async () => {
    const stormy = cargoTransfer('FRIEND', undefined, false, { ionStorm: true });
    await expect(
      stormy.service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Beamen nicht möglich während eines Ionensturms');
    expect(stormy.targetCargo.amount).toBe(0);

    const docked = cargoTransfer('FRIEND', undefined, false, {
      ionStorm: true,
      docked: true,
    });
    await docked.service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');
    expect(docked.targetCargo.amount).toBe(1);
  });

  it('rejects non-beamable cargo', async () => {
    const { service, targetCargo } = cargoTransfer('FRIEND');
    jest.spyOn((service as any).gameData, 'getCommodity').mockReturnValue({
      isBeamable: false,
      bound: false,
    });

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Diese Ware kann nicht gebeamt werden');
    expect(targetCargo.amount).toBe(0);
  });

  it('rejects account-bound cargo between different players', async () => {
    const { service, targetCargo } = cargoTransfer('FRIEND');
    jest.spyOn((service as any).gameData, 'getCommodity').mockReturnValue({
      isBeamable: true,
      bound: true,
    });

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Diese Ware kann nicht gebeamt werden');
    expect(targetCargo.amount).toBe(0);
  });

  it('rejects cargo provisioning to a neutral foreign ship', async () => {
    const { service, targetCargo } = cargoTransfer('NEUTRAL');

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');

    expect(targetCargo.amount).toBe(0);
  });

  it('lets a friend provision a protected foreign ship with cargo', async () => {
    const { service, targetCargo } = cargoTransfer('FRIEND', undefined, true);

    await service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');

    expect(targetCargo.amount).toBe(1);
  });

  it('rejects cargo transfer to a cross-faction enemy', async () => {
    const { service, targetCargo } = cargoTransfer('ENEMY');

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');

    expect(targetCargo.amount).toBe(0);
  });

  it('fails closed when relationship resolution fails', async () => {
    const store = new InMemoryAllianceStore();
    jest
      .spyOn(store, 'findPlayer')
      .mockRejectedValue(new Error('database unavailable'));
    const { service, targetCargo } = cargoTransfer(
      'NEUTRAL',
      new RelationshipResolverService(store, new NoPersonalContactStatusPort()),
    );

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');

    expect(targetCargo.amount).toBe(0);
  });

  it('lets a friend provision a protected foreign ship with torpedoes', async () => {
    const sourceShip = {
      id: 1,
      userId: 10,
      status: 'IDLE',
      runtimeSystems: {},
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const targetShip = {
      id: 2,
      userId: 11,
      status: 'IDLE',
      runtimeSystems: { SHIELDS: { active: true } },
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const sourceStorage = {
      spacecraftId: 1,
      torpedoTypeId: 3,
      commodityId: 4,
      amount: 2,
      isActive: true,
    };
    const targetStorage = {
      spacecraftId: 2,
      torpedoTypeId: 3,
      commodityId: 4,
      amount: 0,
      isActive: false,
    };
    const storageRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(sourceStorage)
        .mockResolvedValueOnce(targetStorage),
      find: jest.fn().mockResolvedValue([targetStorage]),
      create: jest.fn((item) => item),
      save: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn((entity) =>
        entity === Spacecraft
          ? { find: jest.fn().mockResolvedValue([sourceShip, targetShip]) }
          : entity === SpacecraftTorpedoStorage
            ? storageRepo
            : {},
      ),
    };
    const service = new TransferService(
      {} as never,
      { chargeEnergy: jest.fn() } as never,
      { transaction: jest.fn(async (work) => work(manager)) } as never,
      { getCapacity: jest.fn().mockResolvedValue(10) } as never,
      {} as never,
      {} as never,
      {
        resolve: jest.fn().mockResolvedValue({
          ...relationship('FRIEND'),
          mayTransferSafely: false,
          mayProvisionProtectedShip: true,
        }),
      } as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    await service.transferShipTorpedoes(1, 10, 2, 1, 'TO_TARGET');

    expect(targetStorage.amount).toBe(1);
  });

  it('rejects ship cargo transfer to a player in vacation mode', async () => {
    const { service, targetCargo } = cargoTransfer('FRIEND');
    (service as any).interactionContext.load.mockResolvedValue({
      targetOnVacation: true,
    });

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow(
      'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!',
    );
    expect(targetCargo.amount).toBe(0);
  });

  it('rejects provisioning a protected neutral ship', async () => {
    const { service, targetCargo } = cargoTransfer('NEUTRAL', undefined, true);

    await expect(
      service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET'),
    ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');

    expect(targetCargo.amount).toBe(0);
  });

  it('rejects crew transfer from a neutral foreign ship', async () => {
    const sourceShip = {
      id: 1,
      userId: 10,
      status: 'IDLE',
      runtimeSystems: {},
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const targetShip = {
      id: 2,
      userId: 11,
      status: 'IDLE',
      runtimeSystems: {},
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
    };
    const manager = {
      getRepository: jest.fn((entity) =>
        entity === Spacecraft
          ? { find: jest.fn().mockResolvedValue([sourceShip, targetShip]) }
          : {},
      ),
    };
    const service = new TransferService(
      {} as never,
      {} as never,
      { transaction: jest.fn(async (work) => work(manager)) } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        resolve: jest.fn().mockResolvedValue(relationship('NEUTRAL')),
      } as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    await expect(
      service.transferShipCrew(1, 10, 2, 1, 'FROM_TARGET'),
    ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');
  });

  it('lets a friend supply crew to a protected foreign ship', async () => {
    const sourceShip = {
      id: 1,
      userId: 10,
      status: 'IDLE',
      runtimeSystems: {},
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      crew: 2,
      crewMax: 10,
    };
    const targetShip = {
      id: 2,
      userId: 11,
      status: 'IDLE',
      runtimeSystems: { SHIELDS: { active: true } },
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      crew: 0,
      crewMax: 10,
    };
    const assignments = [
      { spacecraftId: 1, crewId: 1 },
      { spacecraftId: 1, crewId: 2 },
    ];
    const crewRepo = {
      find: jest.fn().mockResolvedValue(assignments),
      count: jest.fn().mockResolvedValue(0),
      save: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn((entity) =>
        entity === Spacecraft
          ? { find: jest.fn().mockResolvedValue([sourceShip, targetShip]) }
          : entity === CrewAssignment
            ? crewRepo
            : {},
      ),
      save: jest.fn(),
    };
    const service = new TransferService(
      {} as never,
      { chargeEnergy: jest.fn() } as never,
      { transaction: jest.fn(async (work) => work(manager)) } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        resolve: jest.fn().mockResolvedValue({
          ...relationship('FRIEND'),
          mayTransferSafely: false,
          mayProvisionProtectedShip: true,
        }),
      } as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    await service.transferShipCrew(1, 10, 2, 1, 'TO_TARGET');

    expect(assignments[0].spacecraftId).toBe(2);
  });

  it('keeps the minimum crew aboard an own source ship (STU getBeamableTroopCount)', async () => {
    const sourceShip = {
      id: 1,
      userId: 10,
      status: 'IDLE',
      runtimeSystems: {},
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      crew: 2,
      crewMax: 10,
      crewRequired: 2,
      name: 'Falke',
    };
    const targetShip = {
      id: 2,
      userId: 11,
      status: 'IDLE',
      runtimeSystems: { SHIELDS: { active: true } },
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      crew: 0,
      crewMax: 10,
    };
    const assignments = [
      { spacecraftId: 1, crewId: 1 },
      { spacecraftId: 1, crewId: 2 },
    ];
    const crewRepo = {
      find: jest.fn().mockResolvedValue(assignments),
      count: jest.fn().mockResolvedValue(0),
      save: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn((entity) =>
        entity === Spacecraft
          ? { find: jest.fn().mockResolvedValue([sourceShip, targetShip]) }
          : entity === CrewAssignment
            ? crewRepo
            : {},
      ),
      save: jest.fn(),
    };
    const service = new TransferService(
      {} as never,
      { chargeEnergy: jest.fn() } as never,
      { transaction: jest.fn(async (work) => work(manager)) } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        resolve: jest.fn().mockResolvedValue({
          ...relationship('FRIEND'),
          mayTransferSafely: false,
          mayProvisionProtectedShip: true,
        }),
      } as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    await expect(service.transferShipCrew(1, 10, 2, 1, 'TO_TARGET')).rejects.toThrow(
      'Die Falke kann keine Crew unter die Minimalcrew abgeben',
    );
    expect(crewRepo.save).not.toHaveBeenCalled();
  });
});

function shieldedTarget(
  status: 'FRIEND' | 'NEUTRAL' | RelationshipResolverService,
  targetUserId: number,
  direction?: 'TO_TARGET' | 'FROM_TARGET',
) {
  const ship = (id: number, userId: number, shields: boolean) => ({
    id,
    userId,
    status: 'IDLE',
    runtimeSystems: shields ? { SHIELDS: { active: true } } : {},
    cargoMax: 10,
    crewMax: 10,
    locationId: 20,
    location: { id: 20, kind: 'GALAXY_FIELD' },
  });
  const sourceShip = ship(1, 10, false);
  const targetShip = ship(2, targetUserId, true);
  const spacecraftRepo = {
    findOne: jest
      .fn()
      .mockResolvedValueOnce(sourceShip)
      .mockResolvedValueOnce(targetShip),
    find: jest.fn().mockResolvedValue([sourceShip, targetShip]),
  };
  const dataSource = {
    manager: { sum: async () => 0 },
    getRepository: jest.fn((entity) =>
      entity === Spacecraft
        ? spacecraftRepo
        : {
            count: jest.fn().mockResolvedValue(0),
            findOneBy: jest.fn().mockResolvedValue(null),
          },
    ),
    transaction: jest.fn(async (work) =>
      work({ getRepository: () => spacecraftRepo }),
    ),
  };
  const cargoRepo = {
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({ total: '0' }),
    })),
  };
  const service = new TransferService(
    cargoRepo as never,
    {} as never,
    dataSource as never,
    {} as never,
    {} as never,
    { getCommodity: jest.fn() } as never,
    (typeof status === 'string'
      ? { resolve: jest.fn().mockResolvedValue(relationship(status)) }
      : status) as never,
    {
      load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
    } as never,
  );
  return {
    quote: () => service.getShipTransferQuote(1, 10, 2, direction),
    service,
  };
}

describe('TransferService ship transfer quote matches the transfer action', () => {
  it('reports shields as blocking a transfer to an own shielded ship', async () => {
    const { quote } = shieldedTarget('FRIEND', 10, 'TO_TARGET');

    await expect(quote()).resolves.toMatchObject({
      available: false,
      reason: 'Schilde müssen deaktiviert sein',
      crewTransferAvailable: false,
      torpedoTransferAvailable: false,
    });
  });

  it('reports shields as blocking a withdrawal from a shielded friend', async () => {
    const { quote, service } = shieldedTarget('FRIEND', 11, 'FROM_TARGET');

    await expect(quote()).resolves.toMatchObject({
      available: false,
      reason: 'Schilde müssen deaktiviert sein',
    });
    await expect(
      service.transferShipCrew(1, 10, 2, 1, 'FROM_TARGET'),
    ).rejects.toThrow('Schilde müssen deaktiviert sein');
  });

  it('offers provisioning a shielded friend', async () => {
    const { quote } = shieldedTarget('FRIEND', 11, 'TO_TARGET');

    await expect(quote()).resolves.toMatchObject({
      available: true,
      reason: null,
      crewTransferAvailable: true,
      torpedoTransferAvailable: true,
    });
  });

  it('rejects provisioning a shielded neutral ship in the quote', async () => {
    const { quote } = shieldedTarget('NEUTRAL', 11, 'TO_TARGET');

    await expect(quote()).resolves.toMatchObject({
      available: false,
      reason: 'Transfer nur zwischen Freunden erlaubt',
    });
  });
});

describe('TransferService friendship is decided by the target owner (STU)', () => {
  // Sender 10 owns ship 1, receiver 11 owns ship 2; contacts are directed.
  function resolverWith(
    contacts: Array<[owner: number, contact: number]> = [],
    seed?: (store: InMemoryAllianceStore) => void,
  ) {
    const store = new InMemoryAllianceStore();
    store.addPlayer(10, 'Sender');
    store.addPlayer(11, 'Receiver');
    seed?.(store);
    const resolver = new RelationshipResolverService(store, {
      statuses: async (ownerId, otherIds) =>
        new Map(
          contacts
            .filter(([owner, contact]) => owner === ownerId && otherIds.includes(contact))
            .map(([, contact]) => [contact, 'FRIEND' as const]),
        ),
    });
    jest.spyOn(resolver, 'resolve');
    return resolver;
  }

  const cases: Array<[string, () => RelationshipResolverService, boolean]> = [
    ['only the sender lists the receiver as friend', () => resolverWith([[10, 11]]), false],
    ['only the receiver lists the sender as friend', () => resolverWith([[11, 10]]), true],
    ['both list each other as friend', () => resolverWith([[10, 11], [11, 10]]), true],
    [
      'both are in the same alliance',
      () =>
        resolverWith([], (store) =>
          store.seedAlliance({ name: 'Shared' }, [
            [10, AllianceRole.PRESIDENT],
            [11, AllianceRole.NONE],
          ]),
        ),
      true,
    ],
    [
      'an agreement treats them as friends',
      () =>
        resolverWith([], (store) =>
          store.seedActiveAllianceRelationship({
            firstParty: playerParty(10),
            secondParty: playerParty(11),
            type: AllianceRelationshipType.TRADE_AGREEMENT,
            treatAsFriend: true,
          }),
        ),
      true,
    ],
  ];

  it.each(cases)('cargo to an unprotected ship when %s', async (_, build, allowed) => {
    const resolver = build();
    const { service, targetCargo } = cargoTransfer('NEUTRAL', resolver);

    const transfer = service.transferShipCargo(1, 10, 2, 3, 1, 'TO_TARGET');
    if (allowed) {
      await expect(transfer).resolves.toBeDefined();
      expect(targetCargo.amount).toBe(1);
    } else {
      await expect(transfer).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');
      expect(targetCargo.amount).toBe(0);
    }
    expect(resolver.resolve).toHaveBeenCalledWith(11, 10);
  });

  it.each(cases)(
    'cargo, crew and torpedoes to a protected ship when %s',
    async (_, build, allowed) => {
      const resolver = build();
      const { quote, service } = shieldedTarget(resolver, 11, 'TO_TARGET');

      await expect(quote()).resolves.toMatchObject({
        available: allowed,
        reason: allowed ? null : 'Transfer nur zwischen Freunden erlaubt',
        crewTransferAvailable: allowed,
        torpedoTransferAvailable: allowed,
      });
      if (!allowed) {
        await expect(
          service.transferShipCrew(1, 10, 2, 1, 'TO_TARGET'),
        ).rejects.toThrow('Transfer nur zwischen Freunden erlaubt');
      }
      expect(resolver.resolve).toHaveBeenCalledWith(11, 10);
      expect(resolver.resolve).not.toHaveBeenCalledWith(10, 11);
    },
  );
});

describe('TransferService wreck recovery', () => {
  it('rejects different canonical locations', async () => {
    const ship = {
      id: 1,
      userId: 2,
      locationId: 10,
      location: { id: 10, kind: 'GALAXY_FIELD' },
    };
    const wreck = {
      id: 3,
      locationId: 11,
      location: { id: 11, kind: 'GALAXY_FIELD' },
      cargo: [{ commodityId: 4, amount: 5 }],
    };
    const manager = {
      findOne: jest.fn(async (entity) =>
        entity === Spacecraft
          ? ship
          : entity === SpacecraftWreck
            ? wreck
            : null,
      ),
    };
    const dataSource = {
      transaction: jest.fn(async (work) => work(manager)),
    };
    const service = new TransferService(
      {} as never,
      {} as never,
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    await expect(
      service.recoverWreckCargo(1, 2, 3, 4, 1),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.findOne).toHaveBeenCalledWith(
      Spacecraft,
      expect.objectContaining({
        relations: {
          location: { galaxyField: true, systemField: true },
        },
      }),
    );
  });

  it('recovers an intact module from a wreck into cargo', async () => {
    const ship = {
      id: 1,
      userId: 10,
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      runtimeSystems: {},
      cargoMax: 10,
    };
    const wreck = {
      id: 2,
      locationId: 20,
      location: { id: 20, kind: 'GALAXY_FIELD' },
      cargo: [],
      modules: [{ commodityId: 10101, amount: 1 }],
      torpedoes: [],
      crewCount: 0,
    };
    const cargo = { spacecraftId: 1, commodityId: 10101, amount: 0 };
    const manager = {
      findOne: jest.fn(async (entity) =>
        entity === Spacecraft
          ? ship
          : entity === SpacecraftWreck
            ? wreck
            : cargo,
      ),
      create: jest.fn((_entity, value) => value),
      save: jest.fn(),
      remove: jest.fn(),
    };
    const service = new TransferService(
      {} as never,
      {} as never,
      { transaction: jest.fn(async (work) => work(manager)) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        load: jest.fn().mockResolvedValue({ targetOnVacation: false }),
      } as never,
    );

    withHold(manager, () => [cargo]);
    await service.recoverWreckCargo(1, 10, 2, 10101, 1);

    expect(cargo.amount).toBe(1);
    expect(wreck.modules).toEqual([]);
    expect(manager.remove).toHaveBeenCalledWith(wreck);
  });
});

function disposalFixture() {
  const ship = {
    id: 1,
    userId: 10,
    status: 'IDLE',
    runtimeSystems: {},
  };
  const cargo = [
    { id: 1, spacecraftId: 1, commodityId: 7, amount: 10 },
    { id: 2, spacecraftId: 1, commodityId: 8, amount: 5 },
  ];
  const shipRepo = {
    findOne: jest.fn(async ({ where }) =>
      where.userId === ship.userId ? ship : null,
    ),
  };
  const cargoRepo = {
    // The service edits its own copies of the rows.
    find: jest.fn(async () => cargo.map((row) => ({ ...row }))),
  };
  const manager = {
    getRepository: jest.fn((entity) =>
      entity === Spacecraft ? shipRepo : cargoRepo,
    ),
  };
  const held = withHold(manager as typeof manager & { remove: jest.Mock }, () => cargo);
  const dataSource = {
    transaction: jest.fn(async (callback) => callback(manager)),
  };
  const service = new TransferService(
    cargoRepo as never,
    {} as never,
    dataSource as never,
    {} as never,
    {} as never,
    { getCommodity: (id: number) => ({ name: `Ware ${id}` }) } as never,
    {} as never,
    {} as never,
  );
  return { ship, cargo, shipRepo, cargoRepo, manager: held, service };
}

describe('TransferService cargo disposal', () => {
  it('locks owner and cargo, clamps combined requests and returns actual amounts with the updated hold', async () => {
    const { service, cargo, cargoRepo, shipRepo } = disposalFixture();
    const result = await service.disposeCargo(1, 10, [
      { commodityId: 7, amount: 6 },
      { commodityId: 7, amount: 6 },
      { commodityId: 8, amount: 2 },
    ]);
    expect(result.messages).toEqual([
      '10 Ware 7 entsorgt.',
      '2 Ware 8 entsorgt.',
    ]);
    expect(result.cargo).toEqual([
      expect.objectContaining({ commodityId: 8, amount: 3 }),
    ]);
    expect(result.cargoUsed).toBe(3);
    expect(cargo.map((row) => row.amount)).toEqual([0, 3]);
    expect(shipRepo.findOne).toHaveBeenCalledWith({
      where: { id: 1, userId: 10 },
      lock: { mode: 'pessimistic_write' },
    });
    expect(cargoRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
  });

  it('rejects foreign owners and hyperspace before touching cargo', async () => {
    const { service, ship, cargoRepo, manager } = disposalFixture();
    await expect(
      service.disposeCargo(1, 11, [{ commodityId: 7, amount: 1 }]),
    ).rejects.toThrow('Schiff nicht gefunden');
    ship.runtimeSystems = { WARPDRIVE: { active: true } };
    await expect(
      service.disposeCargo(1, 10, [{ commodityId: 7, amount: 1 }]),
    ).rejects.toThrow('Hyperraum');
    expect(cargoRepo.find).not.toHaveBeenCalled();
    expect(manager.remove).not.toHaveBeenCalled();
  });
});
