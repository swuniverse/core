import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CrewType } from '../colony/entities/crew.entity';
import { GameDataService } from '../game-data/game-data.service';
import { dataDir } from '../game-data/testing/real-game-data';
import { pickCrewPositions, pickDepartingCrew, staffCrewPositions } from './crew-positions';
import { CrewSkill } from './entities/crew-skill.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';

const crew = (crewId: number, expertise: Partial<Record<CrewType, number>> = {}) => ({ crewId, expertise });

describe('pickCrewPositions (STU CrewCreator::createCrewAssignments)', () => {
  it('fills positions in STU order up to the target, the rest become CREWMAN', () => {
    const picked = pickCrewPositions([1, 2, 3, 4, 5].map((id) => crew(id)), {
      CAPTAIN: 1,
      COMMAND: 0,
      SECURITY: 2,
      NAVIGATION: 1,
    });
    expect(Object.fromEntries(picked)).toEqual({
      1: CrewType.CAPTAIN,
      2: CrewType.SECURITY,
      3: CrewType.SECURITY,
      4: CrewType.NAVIGATION,
      5: CrewType.CREWMAN,
    });
  });

  it('prefers the crew with the most expertise in a position', () => {
    const picked = pickCrewPositions(
      [crew(1), crew(2, { SCIENCE: 50 }), crew(3, { SCIENCE: 400, CAPTAIN: 10 })],
      { CAPTAIN: 1, SCIENCE: 1 },
    );
    expect(Object.fromEntries(picked)).toEqual({
      3: CrewType.CAPTAIN,
      2: CrewType.SCIENCE,
      1: CrewType.CREWMAN,
    });
  });
});

describe('staffCrewPositions', () => {
  it('staffs only the owner\'s arrivals into positions still free aboard', async () => {
    const assignments = [
      { crewId: 1, userId: 7, slot: CrewType.CAPTAIN },
      { crewId: 2, userId: 7, slot: null },
      { crewId: 3, userId: 7, slot: null },
      { crewId: 4, userId: 7, slot: null },
    ] as CrewAssignment[];
    const manager = {
      findOneBy: jest.fn(async (entity: unknown) =>
        entity === Spacecraft ? { id: 9, userId: 7, shipClassId: 3 } : entity === ShipClassDef ? { id: 3, key: 'HULL' } : null,
      ),
      find: jest.fn(async (entity: unknown, options: any) => {
        expect(entity).toBe(CrewAssignment);
        expect(options.where).toEqual({ spacecraftId: 9, userId: 7 });
        return assignments;
      }),
      findBy: jest.fn(async (entity: unknown) => {
        expect(entity).toBe(CrewSkill);
        return [{ crewId: 4, position: CrewType.TECHNICAL, expertise: 120 }];
      }),
      save: jest.fn(async (value: unknown) => value),
    };
    const gameData = {
      getShipClassDefByKey: jest.fn(() => ({ stuRumpId: 2101 })),
      getRumpCrewPositions: jest.fn(() => ({ CAPTAIN: 1, COMMAND: 1, TECHNICAL: 1 })),
    };

    await staffCrewPositions(manager as any, gameData as any, [9]);

    expect(assignments.map((assignment) => assignment.slot)).toEqual([
      CrewType.CAPTAIN,
      CrewType.COMMAND,
      CrewType.CREWMAN,
      CrewType.TECHNICAL,
    ]);
    expect(manager.save).toHaveBeenCalledWith(assignments.slice(1));
  });
});

describe('pickDepartingCrew', () => {
  it('sends CREWMAN and unassigned crew first and the captain last', () => {
    const crew = [
      { crewId: 1, slot: CrewType.CAPTAIN },
      { crewId: 2, slot: CrewType.COMMAND },
      { crewId: 3, slot: CrewType.CREWMAN },
      { crewId: 4, slot: CrewType.TECHNICAL },
      { crewId: 5, slot: null },
      { crewId: 6, slot: CrewType.CREWMAN },
    ];
    expect(pickDepartingCrew(crew, 5).map((c) => c.crewId)).toEqual([5, 3, 6, 4, 2]);
    expect(pickDepartingCrew(crew, 0)).toEqual([]);
  });
});

describe('real game data', () => {
  it('gives STU rumps their stu_rumps_cat_role_crew seats', () => {
    // .env's GAME_DATA_PATH is relative to the repo root and misses when jest runs in apps/backend.
    process.env.GAME_DATA_PATH = dataDir;
    const gameData = new GameDataService();
    gameData.onModuleInit();
    // Miranda: category 3 role 1 -> 1/1/1/0/2/1
    expect(gameData.getRumpCrewPositions(3101)).toEqual({
      CAPTAIN: 1, COMMAND: 1, SECURITY: 1, TECHNICAL: 2, NAVIGATION: 1,
    });
    expect(gameData.getRumpCrewPositions(10061)).toMatchObject({ SECURITY: 25 });
    const withPositions = gameData
      .getShipClassDefs()
      .filter((def) => Object.keys(gameData.getRumpCrewPositions(def.stuRumpId)).length > 0);
    expect(withPositions.length).toBeGreaterThan(40);
  });
});
