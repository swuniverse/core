jest.mock('../colony/entities/crew-assignment.entity', () => ({
  CrewAssignment: class CrewAssignment {},
}));
jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
}));
jest.mock('./ship-class.service', () => ({
  ShipClassService: class ShipClassService {},
}));

import { SpacecraftCrewService } from './spacecraft-crew.service';

function createService() {
  const crewAssignmentRepo = {
    count: jest.fn(async () => 0),
    find: jest.fn(async () => []),
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
    delete: jest.fn<Promise<any>, any[]>(async () => ({})),
  };
  const crewRepo = {
    save: jest.fn(async (value) => value),
    delete: jest.fn<Promise<any>, any[]>(async () => ({})),
  };
  const shipRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (value) => value),
    manager: {
      find: jest.fn<Promise<any[]>, any[]>(async () => []),
      findBy: jest.fn<Promise<any[]>, any[]>(async () => []),
    },
  };
  const crewSkillRepo = { find: jest.fn(async () => []) };
  const shipClassRepo = { findOneBy: jest.fn() };
  const gameData: {
    getAllFabricationItems: jest.Mock;
    getShipClassDefByKey?: jest.Mock;
    getRumpCrewPositions?: jest.Mock;
  } = {
    getAllFabricationItems: jest.fn(() => []),
  };
  const service = new SpacecraftCrewService(
    crewAssignmentRepo as any,
    crewRepo as any,
    shipRepo as any,
    crewSkillRepo as any,
    shipClassRepo as any,
    gameData as any,
  );
  return {
    service,
    crewAssignmentRepo,
    crewRepo,
    shipRepo,
    crewSkillRepo,
    shipClassRepo,
    gameData,
  };
}

describe('SpacecraftCrewService', () => {
  it('checks assigned crew count against required ship class crew', async () => {
    const { service, crewAssignmentRepo } = createService();
    crewAssignmentRepo.count.mockResolvedValue(1);
    await expect(
      service.hasEnoughCrew({ id: 10, crewRequired: 2 } as any),
    ).resolves.toBe(false);
    crewAssignmentRepo.count.mockResolvedValue(2);
    await expect(
      service.hasEnoughCrew({ id: 10, crewRequired: 2 } as any),
    ).resolves.toBe(true);
  });

  it('lists own crew by position and expertise, guests last (STU ShowSpacecraftDetails)', async () => {
    const { service, crewAssignmentRepo, crewSkillRepo } = createService();
    crewAssignmentRepo.find.mockResolvedValue([
      { crewId: 1, userId: 8, slot: 'CREWMAN', crew: { name: 'Gast', rank: 'CADET' } },
      { crewId: 2, userId: 7, slot: 'CREWMAN', crew: { name: 'Biggs', rank: 'CADET' } },
      { crewId: 3, userId: 7, slot: 'TECHNICAL', crew: { name: 'Wedge', rank: 'CADET' } },
      { crewId: 4, userId: 7, slot: 'TECHNICAL', crew: { name: 'Han', rank: 'COMMANDER' } },
      { crewId: 5, userId: 7, slot: 'CAPTAIN', crew: { name: 'Leia', rank: 'COMMANDER' } },
    ] as never);
    crewSkillRepo.find.mockResolvedValue([{ crewId: 3, position: 'TECHNICAL', expertise: 50 }] as never);
    const roster = await service.getAssignedCrew({ id: 10, userId: 7 });
    expect(roster.map((member) => [member.name, member.position, member.guest])).toEqual([
      ['Leia', 'CAPTAIN', false],
      ['Wedge', 'TECHNICAL', false],
      ['Han', 'TECHNICAL', false],
      ['Biggs', 'CREWMAN', false],
      ['Gast', 'CREWMAN', true],
    ]);
    expect(roster[0].rankLabel).toEqual(expect.any(String));
  });

  it('returns crew positions with hull targets and unassigned crew', async () => {
    const { service, crewAssignmentRepo, shipRepo, shipClassRepo, gameData } =
      createService();
    shipRepo.findOne.mockResolvedValue({
      id: 10,
      userId: 7,
      shipClassId: 3,
      status: 'IDLE',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 3,
      key: 'REBEL_CRUISER',
    });
    gameData.getShipClassDefByKey = jest.fn(() => ({ stuRumpId: 2101 }));
    gameData.getRumpCrewPositions = jest.fn(() => ({
        CAPTAIN: 1,
        COMMAND: 1,
        SECURITY: 2,
        SCIENCE: 1,
        TECHNICAL: 1,
        NAVIGATION: 1,
      }));
    crewAssignmentRepo.find.mockResolvedValue([
      {
        crewId: 4,
        userId: 7,
        slot: 'CAPTAIN',
        crew: {
          name: 'Leia',
          type: 'CAPTAIN',
          gender: 'FEMALE',
          originColony: { id: 8, name: 'Alderaan' },
        },
      },
      {
        crewId: 5,
        userId: 7,
        slot: null,
        crew: {
          name: 'Han',
          type: 'CREWMAN',
          gender: 'MALE',
          originColony: null,
        },
      },
    ] as never);

    const result = await service.getCrewManagement(10, 7);

    expect(result.positions.find((position) => position.slot === 'CAPTAIN')).toEqual(
      expect.objectContaining({ target: 1, crew: [expect.objectContaining({ id: 4 })] }),
    );
    expect(result.positions.find((position) => position.slot === 'SECURITY')).toEqual(
      expect.objectContaining({ target: 2, crew: [] }),
    );
    expect(result.unassignedCrew).toEqual([
      expect.objectContaining({ id: 5, name: 'Han', position: null }),
    ]);
  });

  describe('assignSlot', () => {
    function withTransaction(crew: Array<{ crewId: number; slot: string | null }>, ship: unknown = { id: 10, userId: 7, shipClassId: 3 }) {
      const ctx = createService();
      ctx.gameData.getShipClassDefByKey = jest.fn(() => ({ stuRumpId: 3101 }));
      ctx.gameData.getRumpCrewPositions = jest.fn(() => ({ CAPTAIN: 1, TECHNICAL: 2 }));
      ctx.shipRepo.findOne.mockResolvedValue(ship);
      const rows = crew.map((row) => ({ ...row, spacecraftId: 10, userId: 7 }));
      const tx = {
        findOne: jest.fn(async () => ship),
        findOneBy: jest.fn(async (entity: { name: string }, where: any) =>
          entity.name === 'CrewAssignment'
            ? (rows.find((row) => row.crewId === where.crewId && where.userId === 7) ?? null)
            : { id: 3, key: 'REBEL_CRUISER' },
        ),
        countBy: jest.fn(async (_entity: unknown, where: any) => rows.filter((row) => row.slot === where.slot).length),
        save: jest.fn(async (value: unknown) => value),
      };
      (ctx.shipRepo.manager as any).transaction = jest.fn(async (work: (m: typeof tx) => unknown) => work(tx));
      return { ...ctx, rows, tx };
    }

    it('rejects a ship of another owner', async () => {
      const { service } = withTransaction([], null);
      await expect(service.assignSlot(10, 4, 99, 'CAPTAIN' as any)).rejects.toThrow('Schiff nicht gefunden');
    });

    it('rejects unknown positions', async () => {
      const { service } = withTransaction([{ crewId: 4, slot: 'CREWMAN' }]);
      await expect(service.assignSlot(10, 4, 7, 'JANITOR' as any)).rejects.toThrow('Unbekannte Crewposition');
    });

    it('moves crew into a free seat and rejects a full position', async () => {
      const { service, rows } = withTransaction([
        { crewId: 1, slot: 'CAPTAIN' },
        { crewId: 4, slot: 'CREWMAN' },
      ]);
      await expect(service.assignSlot(10, 4, 7, 'CAPTAIN' as any)).rejects.toThrow('Diese Crewposition ist voll besetzt');
      await service.assignSlot(10, 4, 7, 'TECHNICAL' as any);
      expect(rows.find((row) => row.crewId === 4)?.slot).toBe('TECHNICAL');
    });

    it('swaps two crew members without a capacity check', async () => {
      const { service, rows } = withTransaction([
        { crewId: 1, slot: 'CAPTAIN' },
        { crewId: 4, slot: 'CREWMAN' },
      ]);
      await service.assignSlot(10, 4, 7, 'CAPTAIN' as any, 1);
      expect(rows.map((row) => row.slot)).toEqual(['CREWMAN', 'CAPTAIN']);
    });
  });

  it('renames the complete crew and individual crew members with trimmed names', async () => {
    const { service, crewAssignmentRepo, crewRepo, shipRepo } = createService();
    shipRepo.findOne.mockResolvedValue({
      id: 10,
      userId: 7,
      shipClassId: 3,
      status: 'IDLE',
    });
    const crew = { id: 4, name: 'Crew 4' };
    crewAssignmentRepo.findOne.mockResolvedValue({
      crewId: 4,
      userId: 7,
      spacecraftId: 10,
      crew,
    });
    crewAssignmentRepo.find.mockResolvedValue([
      { crewId: 4, userId: 7, spacecraftId: 10, crew },
      { crewId: 5, userId: 7, spacecraftId: 10, crew: { id: 5, name: 'Crew 5' } },
    ] as never);

    await service.renameCrewMember(10, 4, 7, '  Luke Skywalker  ');
    expect(crewRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Luke Skywalker' }),
    );

    await service.renameCrew(10, 7, '  Rogue  ');
    expect(crewRepo.save).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Rogue 1' }),
        expect.objectContaining({ name: 'Rogue 2' }),
      ]),
    );
  });

  it('returns expertise, automatic rank and promotion eligibility for crew management', async () => {
    const { service, crewAssignmentRepo, crewSkillRepo, shipRepo, shipClassRepo } = createService();
    shipRepo.findOne.mockResolvedValue({
      id: 10,
      userId: 7,
      shipClassId: 3,
      status: 'IDLE',
    });
    shipClassRepo.findOneBy.mockResolvedValue({ id: 3, key: 'REBEL_CRUISER' });
    crewSkillRepo.find.mockResolvedValue([
      { crewId: 4, position: 'COMMAND', expertise: 10_000 },
    ] as never);
    crewAssignmentRepo.find.mockResolvedValue([
      {
        crewId: 4,
        userId: 7,
        slot: 'COMMAND',
        crew: {
          name: 'Leia',
          type: 'CAPTAIN',
          gender: 'FEMALE',
          rank: 'LIEUTENANT_COMMANDER',
        },
      },
    ] as never);

    const result = await service.getCrewManagement(10, 7);

    expect(result.positions[1].crew[0]).toEqual(
      expect.objectContaining({
        rank: 'LIEUTENANT_COMMANDER',
        rankLabel: 'Oberleutnant',
        expertise: [{ position: 'COMMAND', amount: 10_000 }],
        promotion: { rank: 'COMMANDER', label: 'Commander' },
      }),
    );
  });

  it('shows own crew rank names in crew management and promotion', async () => {
    const { service, crewAssignmentRepo, crewSkillRepo, shipRepo, shipClassRepo } = createService();
    shipRepo.findOne.mockResolvedValue({ id: 10, userId: 7, shipClassId: 3, status: 'IDLE' });
    shipClassRepo.findOneBy.mockResolvedValue({ id: 3, key: 'REBEL_CRUISER' });
    crewSkillRepo.find.mockResolvedValue([{ crewId: 4, position: 'COMMAND', expertise: 10_000 }] as never);
    crewAssignmentRepo.find.mockResolvedValue([
      { crewId: 4, userId: 7, slot: 'COMMAND', crew: { name: 'Leia', rank: 'LIEUTENANT_COMMANDER', species: { name: "Twi'lek" } } },
    ] as never);
    shipRepo.manager.find.mockResolvedValue([
      { userId: 7, rank: 'LIEUTENANT_COMMANDER', name: 'Staffelführerin' },
      { userId: 7, rank: 'COMMANDER', name: 'Geschwaderführerin' },
    ]);

    const result = await service.getCrewManagement(10, 7);

    expect(result.positions[1].crew[0]).toEqual(
      expect.objectContaining({
        rankLabel: 'Staffelführerin',
        speciesLabel: "Twi'lek",
        promotion: { rank: 'COMMANDER', label: 'Geschwaderführerin' },
      }),
    );
  });

  it('labels scanned crew with each owner\'s rank names', async () => {
    const { service, crewAssignmentRepo, shipRepo, gameData } = createService();
    gameData.getShipClassDefByKey = jest.fn(() => undefined);
    crewAssignmentRepo.find.mockResolvedValue([
      { crewId: 4, userId: 7, slot: 'CREWMAN', crew: { name: 'Leia', rank: 'CADET', species: { name: 'Mensch' } } },
      { crewId: 5, userId: 8, slot: 'CREWMAN', crew: { name: 'Han', rank: 'CADET', species: { name: 'Duros' } } },
    ] as never);
    shipRepo.manager.findBy.mockResolvedValue([
      { id: 7, username: 'Rebellin' },
      { id: 8, username: 'Schmuggler' },
    ]);
    shipRepo.manager.find.mockResolvedValue([{ userId: 7, rank: 'CADET', name: 'Rekrutin' }]);

    const crewmen = (await service.getScanCrew({ id: 10, shipClassId: null } as any)).find(
      (position) => position.slot === 'CREWMAN',
    );

    expect(crewmen?.crew).toEqual([
      { id: 4, name: 'Leia', rankLabel: 'Rekrutin', speciesLabel: 'Mensch', ownerName: 'Rebellin' },
      { id: 5, name: 'Han', rankLabel: 'Kadett', speciesLabel: 'Duros', ownerName: 'Schmuggler' },
    ]);
  });

  it('syncs the legacy ship crew cache from assignments', async () => {
    const { service, crewAssignmentRepo, shipRepo } = createService();
    crewAssignmentRepo.count.mockResolvedValue(4);
    const ship = { id: 10, shipClassId: 1, crew: 0 } as any;
    await service.syncCrewCache(ship);
    expect(ship.crew).toBe(4);
    expect(shipRepo.save).toHaveBeenCalledWith(ship);
  });

  it('uses persisted buildplan crew at runtime regardless of module crew', async () => {
    const { service, gameData } = createService();
    gameData.getAllFabricationItems.mockReturnValue([
      {
        moduleType: 'Standard-Deflektorschild',
        moduleLevel: 1,
        shipyardModuleStats: { crew: 1 },
      },
    ]);
    await expect(
      service.getRequiredCrew({
        id: 10,
        crewRequired: 0,
        modules: [{ moduleType: 'Standard-Deflektorschild', level: 1 }],
      } as any),
    ).resolves.toBe(0);
  });
});
