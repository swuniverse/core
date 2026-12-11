import { randomInt } from 'node:crypto';
import { Not, type EntityManager } from 'typeorm';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewGender, CrewType } from '../colony/entities/crew.entity';
import type { GameDataService } from '../game-data/game-data.service';
import { DROID_CREW_SPECIES_ID } from '../../database/crew-species-catalog';
import { staffCrewPositions } from './crew-positions';
import { Spacecraft } from './entities/spacecraft.entity';

/** Filter for crew assignments: everyone but droids. */
export const NO_DROIDS = { crew: { speciesId: Not(DROID_CREW_SPECIES_ID) } };

/** New droids of the player, not yet assigned anywhere. */
export const buildDroids = (manager: EntityManager, userId: number, amount: number): Promise<Crew[]> =>
  manager.save(
    Crew,
    Array.from({ length: amount }, () =>
      manager.create(Crew, {
        userId,
        name: `B1-${randomInt(1000, 10_000)}`,
        type: CrewType.CREWMAN,
        gender: CrewGender.DIVERSE,
        speciesId: DROID_CREW_SPECIES_ID,
      }),
    ),
  );

/**
 * Creates droids where the player gets them: aboard a ship, on a colony or waiting at a trade post.
 * Runs in the caller's transaction. Crew limits do not stop a find, see `ColonyCrewService`.
 */
export async function createDroidCrew(
  manager: EntityManager,
  gameData: GameDataService | undefined,
  userId: number,
  amount: number,
  place: { spacecraftId: number } | { colonyId: number } | { tradePostId: number },
): Promise<Crew[]> {
  if (amount <= 0) return [];
  const droids = await buildDroids(manager, userId, amount);
  await manager.save(CrewAssignment, droids.map(({ id }) => manager.create(CrewAssignment, { crewId: id, userId, ...place })));
  if ('spacecraftId' in place) {
    // Saved as an entity: the first crew aboard switches the basic systems on.
    const ship = await manager.findOneByOrFail(Spacecraft, { id: place.spacecraftId });
    ship.crew = await manager.countBy(CrewAssignment, place);
    await manager.save(Spacecraft, ship);
    await staffCrewPositions(manager, gameData, [ship.id]);
  } else if ('colonyId' in place) {
    await manager.update(ColonyChangeable, place, { trainedCrew: await manager.countBy(CrewAssignment, place) });
  }
  return droids;
}
