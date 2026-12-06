import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CrewType } from '../colony/entities/crew.entity';
import { pickCrewPositions, staffCrewPositions } from './crew-positions';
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
      getShipyardRumpCrew: jest.fn(() => ({ positions: { CAPTAIN: 1, COMMAND: 1, TECHNICAL: 1 } })),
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
