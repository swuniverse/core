import { BadRequestException } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { CREW_PORTRAIT_SLOTS, assetCrewPortraitUrl, crewSpeciesPortraitUrl, droidPortraitUrl, isAlternativeDroidPortrait, type CrewSpeciesSelectionDto } from '@swuniverse/shared';
import { DROID_CREW_SPECIES_ID, catalogPortraitFolder } from '../../database/crew-species-catalog';
import { User } from '../auth/user.entity';
import { CrewGender, type Crew } from '../colony/entities/crew.entity';
import { CrewSpecies } from './entities/crew-species.entity';
import { UserCrewSpecies } from './entities/user-crew-species.entity';

/** Catalog Human, the column default and the species of players without a faction. */
export const FALLBACK_CREW_SPECIES_ID = 1;

export interface RolledCrewSpecies {
  speciesId: number;
  gender: CrewGender;
}

/** STU `CrewRaceRepository::getSelectableForUser`: standard species of the faction plus accepted own or shared ones. */
export async function selectableCrewSpecies(manager: EntityManager, user: Pick<User, 'id' | 'faction'>): Promise<CrewSpecies[]> {
  if (!user.faction) return [];
  const faction = user.faction;
  return (await manager.find(CrewSpecies, { order: { name: 'ASC', id: 'ASC' } }))
    .filter((species) =>
      species.factions.includes(faction) &&
      (species.standard || (species.accepted && species.creatorUserId !== null && (species.shared || species.creatorUserId === user.id))),
    )
    .sort((a, b) => Number(b.standard) - Number(a.standard));
}

/** STU `CrewCreator`: without a selection the player starts with the faction's standard species. */
async function ensureSelection(manager: EntityManager, user: Pick<User, 'id' | 'faction'>): Promise<UserCrewSpecies[]> {
  const find = () => manager.find(UserCrewSpecies, { where: { userId: user.id }, relations: { species: true } });
  const rows = await find();
  if (rows.length || !user.faction) return rows;
  const standard = (await selectableCrewSpecies(manager, user)).filter((species) => species.standard);
  if (!standard.length) return rows;
  await manager
    .createQueryBuilder()
    .insert()
    .into(UserCrewSpecies)
    .values(standard.map((species) => ({ userId: user.id, speciesId: species.id, chance: species.chance })))
    .orIgnore()
    .execute();
  return find();
}

async function loadUser(manager: EntityManager, userId: number, lock = false): Promise<User> {
  const user = await manager.findOne(User, {
    where: { id: userId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!user) throw new BadRequestException('Spieler nicht gefunden');
  return user;
}

/**
 * STU `CrewCreator::create`: picks a species weighted by the player's chances,
 * then the gender by the species' male ratio. Load once per batch of new crew.
 */
export async function loadCrewSpeciesRoller(
  manager: EntityManager,
  userId: number,
  random: () => number = Math.random,
): Promise<() => RolledCrewSpecies> {
  const user = await manager.findOne(User, { where: { id: userId } });
  const rows = user ? await ensureSelection(manager, user) : [];
  const pool = rows.length
    ? rows.map((row) => ({ species: row.species!, weight: row.chance }))
    : [{ species: await manager.findOneByOrFail(CrewSpecies, { id: FALLBACK_CREW_SPECIES_ID }), weight: 1 }];
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
  return () => {
    let pick = random() * total;
    const { species } = pool.find((entry) => (pick -= entry.weight) < 0) ?? pool[pool.length - 1];
    return {
      speciesId: species.id,
      gender: random() * 100 < species.maleRatio ? CrewGender.MALE : CrewGender.FEMALE,
    };
  };
}

/** Portrait genders a species needs by its male ratio (STU `CrewRaceGraphics`). */
export const portraitGenders = (maleRatio: number): Array<'m' | 'w'> =>
  [...(maleRatio > 0 ? ['m' as const] : []), ...(maleRatio < 100 ? ['w' as const] : [])];

/** Accepted player species have public portraits; catalog species only via `catalogPortraitFolder`. */
const hasPublicPortraits = (species: CrewSpecies) => species.accepted && !species.standard && species.graphicsVersion > 0;

/** STU `CrewRace::getImagePath(gender, imageType)` for one crew member at its position. */
export function crewPortraitUrl(
  crew: Pick<Crew, 'id' | 'gender' | 'type' | 'speciesId' | 'species'>,
  position?: string | null,
): string | null {
  // Droids have no gender: one in five shows the alternative picture of its position.
  if (crew.speciesId === DROID_CREW_SPECIES_ID) return droidPortraitUrl(position ?? crew.type, isAlternativeDroidPortrait(crew.id));
  const gender = crew.gender === CrewGender.MALE ? 'm' : crew.gender === CrewGender.FEMALE ? 'w' : null;
  if (!gender) return null;
  const folder = catalogPortraitFolder(crew.speciesId);
  if (folder) return assetCrewPortraitUrl(folder, gender, position ?? crew.type);
  if (!crew.species || !hasPublicPortraits(crew.species)) return null;
  const slot = CREW_PORTRAIT_SLOTS[position ?? crew.type] ?? CREW_PORTRAIT_SLOTS.CREWMAN;
  return crewSpeciesPortraitUrl(crew.species.id, `${gender}${slot}`, crew.species.graphicsVersion);
}

/** All six position portraits per gender, for the species list in the settings. */
function speciesPortraits(species: CrewSpecies): string[] {
  const folder = catalogPortraitFolder(species.id);
  if (!folder && !hasPublicPortraits(species)) return [];
  return portraitGenders(species.maleRatio).flatMap((gender) =>
    [1, 2, 3, 4, 5, 6].map((slot) =>
      folder ? `/assets/crew/${folder}/${gender}${slot}.png` : crewSpeciesPortraitUrl(species.id, `${gender}${slot}`, species.graphicsVersion),
    ),
  );
}

/** STU `ShowCrewRaceManagement`: selectable species with the player's chance, selected ones first. */
export async function listCrewSpeciesSelection(manager: EntityManager, userId: number): Promise<CrewSpeciesSelectionDto[]> {
  const user = await loadUser(manager, userId);
  const [rows, selectable] = await Promise.all([ensureSelection(manager, user), selectableCrewSpecies(manager, user)]);
  const chances = new Map(rows.map((row) => [row.speciesId, row.chance]));
  const species = [...rows.map((row) => row.species!).filter((s) => !selectable.some((x) => x.id === s.id)), ...selectable];
  const creatorIds = [...new Set(species.map((s) => s.creatorUserId).filter((id): id is number => id !== null))];
  const creators = creatorIds.length ? await manager.findBy(User, { id: In(creatorIds) }) : [];
  const total = rows.reduce((sum, row) => sum + row.chance, 0);
  return species
    .map((s) => {
      const chance = chances.get(s.id) ?? null;
      return {
        id: s.id,
        name: s.name,
        standard: s.standard,
        creatorName: creators.find((creator) => creator.id === s.creatorUserId)?.username ?? null,
        maleRatio: s.maleRatio,
        chance,
        share: chance === null || !total ? null : Math.round((chance / total) * 1000) / 10,
        portraits: speciesPortraits(s),
      };
    })
    .sort((a, b) => Number(b.chance !== null) - Number(a.chance !== null));
}

/** Serialized per player so concurrent removals cannot drop the last selection. */
function mutate<T>(manager: EntityManager, userId: number, action: (tx: EntityManager, user: User) => Promise<T>): Promise<T> {
  return manager.transaction(async (tx) => action(tx, await loadUser(tx, userId, true)));
}

async function selected(tx: EntityManager, userId: number, speciesId: number): Promise<UserCrewSpecies> {
  const row = await tx.findOne(UserCrewSpecies, { where: { userId, speciesId } });
  if (!row) throw new BadRequestException('Diese Crew-Spezies ist nicht ausgewählt');
  return row;
}

/** STU `SelectCrewRace`. */
export function selectCrewSpecies(manager: EntityManager, userId: number, speciesId: number): Promise<void> {
  return mutate(manager, userId, async (tx, user) => {
    await ensureSelection(tx, user);
    const species = (await selectableCrewSpecies(tx, user)).find((s) => s.id === speciesId);
    if (!species) throw new BadRequestException('Diese Crew-Spezies kann nicht ausgewählt werden');
    if (await tx.exists(UserCrewSpecies, { where: { userId, speciesId } }))
      throw new BadRequestException('Diese Crew-Spezies ist bereits ausgewählt');
    await tx.insert(UserCrewSpecies, { userId, speciesId, chance: species.chance });
  });
}

/** STU `UpdateUserCrewRaceChance`. */
export async function setCrewSpeciesChance(manager: EntityManager, userId: number, speciesId: number, chance: unknown): Promise<void> {
  if (!Number.isInteger(chance) || (chance as number) < 1 || (chance as number) > 100)
    throw new BadRequestException('Die Zufallsrate muss eine Zahl zwischen 1 und 100 sein');
  return mutate(manager, userId, async (tx) => {
    await selected(tx, userId, speciesId);
    await tx.update(UserCrewSpecies, { userId, speciesId }, { chance: chance as number });
  });
}

/** STU `RemoveCrewRace`. */
export function removeCrewSpecies(manager: EntityManager, userId: number, speciesId: number): Promise<void> {
  return mutate(manager, userId, async (tx) => {
    await selected(tx, userId, speciesId);
    if ((await tx.count(UserCrewSpecies, { where: { userId } })) <= 1)
      throw new BadRequestException('Es muss mindestens eine Crew-Spezies ausgewählt bleiben');
    await tx.delete(UserCrewSpecies, { userId, speciesId });
  });
}
