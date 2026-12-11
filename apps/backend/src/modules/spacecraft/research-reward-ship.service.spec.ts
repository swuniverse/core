// Building the ship is covered by ship-commissioning.int-spec.ts.
jest.mock('./ship-commissioning', () => ({ commissionShip: jest.fn(async () => ({ id: 1 })), resolveShipFit: jest.fn(() => ['fit']) }));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../starmap/entities/space-location.entity', () => ({
  SpaceLocation: class SpaceLocation {},
}));
jest.mock('./entities/ship-class-def.entity', () => ({
  ShipClassDef: class ShipClassDef {},
}));
jest.mock('../research/research-reward-grant.service', () => ({
  ResearchRewardGrantService: class ResearchRewardGrantService {},
}));
jest.mock('./ship-class-discovery.service', () => ({
  ShipClassDiscoveryService: class ShipClassDiscoveryService {},
}));

import { Colony } from '../colony/entities/colony.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { commissionShip } from './ship-commissioning';
import { ResearchRewardShipService } from './research-reward-ship.service';

const shipClass = {
  id: 3,
  key: 'frigate',
  name: 'Frigate',
  hullBase: 100,
  shieldBase: 50,
  epsBase: 20,
  warpdriveBase: 5,
  crewMin: 2,
  crewMax: 4,
  cargoCapacity: 10,
  batteryBase: 1,
  reactorBase: 2,
};

function setup(opts: {
  reserve?: any;
  colony?: any;
  tech?: any;
  commodity?: any;
}) {
  const saved: Record<string, any[]> = {};
  const repos = new Map<any, any>();
  const makeRepo = (cls: any, extra: object = {}) => {
    const name = cls.name;
    saved[name] = [];
    const repo = {
      create: (v: any) => ({ ...v }),
      save: jest.fn(async (v: any) => {
        v.id ??= saved[name].length + 1;
        if (!saved[name].includes(v)) saved[name].push(v);
        return v;
      }),
      ...extra,
    };
    repos.set(cls, repo);
  };
  makeRepo(Colony, { findOne: jest.fn(async () => opts.colony ?? null) });
  makeRepo(SpaceLocation, { findOneBy: jest.fn(async () => ({ id: 9 })) });
  makeRepo(ShipClassDef, { findOneBy: jest.fn(async () => shipClass) });
  const manager = { getRepository: (cls: any) => repos.get(cls) };
  let committed = true;
  const dataSource = {
    getRepository: (cls: any) => repos.get(cls),
    transaction: async (fn: any) => {
      try {
        return await fn(manager);
      } catch (e) {
        committed = false;
        throw e;
      }
    },
  };
  const grants = {
    reserve: jest.fn(async () => opts.reserve ?? { outcome: 'reserved' }),
    complete: jest.fn(async () => true),
  };
  const gameData = {
    getTech: () => opts.tech ?? reward,
    getFabricationItemByOutputCommodity: () =>
      opts.commodity === undefined
        ? { moduleType: 'HULL', shipyardType: 'HULL', moduleLevel: 1 }
        : opts.commodity,
  };
  const discovery = { discover: jest.fn(async () => ({ discovered: true })) };
  const service = new ResearchRewardShipService(
    dataSource as any,
    gameData as any,
    grants as any,
    discovery as any,
  );
  return { service, grants, discovery, committed: () => committed };
}

const reward = {
  id: 7,
  shipReward: {
    shipClassKey: 'frigate',
    moduleSelections: [{ slotId: 'hull', commodityId: 100 }],
  },
};

describe('ResearchRewardShipService', () => {
  beforeEach(() => jest.mocked(commissionShip).mockClear());

  it('files the reward hull as a research database entry, even without a colony', async () => {
    for (const colony of [{ id: 1, systemFieldId: 5 }, undefined]) {
      const { service, discovery } = setup({ colony });
      await service.grantShipReward(1, 7);
      expect(discovery.discover).toHaveBeenCalledWith({
        userId: 1,
        shipClassId: 3,
        sourceSpacecraftId: null,
        targetSpacecraftId: null,
        source: 'RESEARCH',
      });
    }
  });

  it('files no hull for research without ship reward', async () => {
    const { service, discovery } = setup({
      reserve: { outcome: 'no-mapping' },
      tech: { id: 7 },
    });
    await service.grantShipReward(1, 7);
    expect(discovery.discover).not.toHaveBeenCalled();
  });

  it('spawns a configured ship with modules and crew and completes the grant', async () => {
    const { service, grants } = setup({
      colony: { id: 1, systemFieldId: 5 },
    });
    const result = await service.grantShipReward(1, 7);
    expect(result).toEqual({
      outcome: 'granted',
      shipId: 1,
      shipClassName: 'Frigate',
    });
    expect(commissionShip).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ userId: 1, hull: shipClass, locationId: 9, fit: ['fit'], load: 'FULL', crew: 'CREATE' }),
    );
    expect(grants.complete).toHaveBeenCalledTimes(1);
  });

  it('creates no ship without a colony and leaves the grant resumable', async () => {
    const { service, grants } = setup({});
    expect(await service.grantShipReward(1, 7)).toEqual({
      outcome: 'no-colony',
    });
    expect(commissionShip).not.toHaveBeenCalled();
    expect(grants.complete).not.toHaveBeenCalled();
  });

  it('rolls back on invalid module configuration', async () => {
    const { service, grants, committed } = setup({
      colony: { id: 1, systemFieldId: 5 },
      commodity: null,
    });
    await expect(service.grantShipReward(1, 7)).rejects.toThrow(
      /not a ship module/,
    );
    expect(committed()).toBe(false);
    expect(commissionShip).not.toHaveBeenCalled();
    expect(grants.complete).not.toHaveBeenCalled();
  });

  it('spawns nothing for completed grants or missing mapping', async () => {
    for (const outcome of ['already-granted', 'no-mapping']) {
      const { service } = setup({
        reserve: { outcome },
        colony: { id: 1, systemFieldId: 5 },
      });
      expect(await service.grantShipReward(1, 7)).toEqual({ outcome });
      expect(commissionShip).not.toHaveBeenCalled();
    }
  });

  it('is idempotent across repeated calls', async () => {
    const { service, grants } = setup({
      colony: { id: 1, systemFieldId: 5 },
    });
    await service.grantShipReward(1, 7);
    grants.reserve.mockResolvedValue({ outcome: 'already-granted' } as any);
    await service.grantShipReward(1, 7);
    expect(commissionShip).toHaveBeenCalledTimes(1);
  });
});
