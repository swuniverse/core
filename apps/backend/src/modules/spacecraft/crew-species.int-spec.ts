import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { Crew, CrewGender, CrewType } from '../colony/entities/crew.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { DROID_CREW_SPECIES_ID } from '../../database/crew-species-catalog';
import { CrewSpecies } from './entities/crew-species.entity';
import { UserCrewSpecies } from './entities/user-crew-species.entity';
import {
  crewPortraitUrl,
  listCrewSpeciesSelection,
  loadCrewSpeciesRoller,
  removeCrewSpecies,
  selectCrewSpecies,
  setCrewSpeciesChance,
} from './crew-species';

describe('crew species (PostgreSQL, soc-AUD-12e)', () => {
  let dataSource: DataSource;
  let rebel: User;
  let imperial: User;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(dataSource);
    rebel = await createUser(dataSource, { faction: Faction.REBEL_ALLIANCE });
    imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE });
  });

  const sequence = (...values: number[]) => () => values.shift() ?? 0;
  const custom = (values: Partial<CrewSpecies>) =>
    dataSource.getRepository(CrewSpecies).save({
      name: 'Ithorianer', factions: [Faction.REBEL_ALLIANCE], chance: 20, maleRatio: 100, standard: false,
      accepted: true, shared: false, creatorUserId: imperial.id, ...values,
    });

  it('selects the faction standard species on first use and lists shares', async () => {
    const list = await listCrewSpeciesSelection(dataSource.manager, imperial.id);
    expect(list.map((s) => [s.name, s.chance, s.share])).toEqual([
      ['Chiss', 5, 5],
      ['Duros', 5, 5],
      ['Mensch', 85, 85],
      ['Pantoraner', 5, 5],
    ]);
    expect(await dataSource.getRepository(UserCrewSpecies).countBy({ userId: imperial.id })).toBe(4);
  });

  it('rolls species by weight and gender by male ratio', async () => {
    await dataSource.getRepository(UserCrewSpecies).save([
      { userId: rebel.id, speciesId: 1, chance: 30 },
      { userId: rebel.id, speciesId: 2, chance: 10 },
    ]);
    // 0.8 * 40 = 32 → second entry (Mon Calamari); 0.2 * 100 = 20 < 50 → male.
    const roll = await loadCrewSpeciesRoller(dataSource.manager, rebel.id, sequence(0.8, 0.2, 0.1, 0.9));
    expect(roll()).toEqual({ speciesId: 2, gender: CrewGender.MALE });
    expect(roll()).toEqual({ speciesId: 1, gender: CrewGender.FEMALE });
  });

  it('falls back to Human for players without a faction', async () => {
    const npc = await createUser(dataSource, { faction: null });
    const roll = await loadCrewSpeciesRoller(dataSource.manager, npc.id, sequence(0.5, 0.7));
    expect(roll()).toEqual({ speciesId: 1, gender: CrewGender.FEMALE });
  });

  it('gives new colony crew a rolled species', async () => {
    const colony = await dataSource.getRepository(Colony).save({ name: 'Yavin', userId: imperial.id, colonyClassId: 800800001 } as Colony);
    const service = new ColonyCrewService(
      dataSource.getRepository(Colony), undefined as never, undefined as never,
      dataSource.getRepository(Crew), dataSource.getRepository(CrewAssignment),
      undefined as never, undefined as never, undefined as never, undefined as never,
    );
    // Cache refresh needs colony stats; not part of this check.
    jest.spyOn(service as never as { refreshColonyCrewCache: () => Promise<void> }, 'refreshColonyCrewCache').mockResolvedValue();
    await service.createCrewOnColony(colony, 3);
    const crew = await dataSource.getRepository(Crew).findBy({ userId: imperial.id });
    expect(crew).toHaveLength(3);
    expect(crew.every((member) => [7, 8, 9, 10].includes(member.speciesId))).toBe(true);
    expect(crew.every((member) => member.gender !== CrewGender.DIVERSE)).toBe(true);
  });

  it('selects, weights and removes species like STU', async () => {
    const own = await custom({ creatorUserId: rebel.id });
    await selectCrewSpecies(dataSource.manager, rebel.id, own.id);
    await setCrewSpeciesChance(dataSource.manager, rebel.id, own.id, 100);
    await expect(selectCrewSpecies(dataSource.manager, rebel.id, own.id)).rejects.toThrow('bereits ausgewählt');
    await expect(setCrewSpeciesChance(dataSource.manager, rebel.id, own.id, 0)).rejects.toThrow('zwischen 1 und 100');
    await expect(setCrewSpeciesChance(dataSource.manager, rebel.id, own.id, 2.5)).rejects.toThrow('zwischen 1 und 100');
    const list = await listCrewSpeciesSelection(dataSource.manager, rebel.id);
    expect(list.find((s) => s.id === own.id)).toMatchObject({ chance: 100, share: 50, creatorName: rebel.username, standard: false });

    for (const id of [1, 2, 3, 4, 5]) await removeCrewSpecies(dataSource.manager, rebel.id, id);
    await removeCrewSpecies(dataSource.manager, rebel.id, own.id);
    await expect(removeCrewSpecies(dataSource.manager, rebel.id, 6)).rejects.toThrow('mindestens eine');
  });

  it('only offers species of the own faction that are standard, own or shared and accepted', async () => {
    const foreignPrivate = await custom({});
    const shared = await custom({ name: 'Rodianer', shared: true });
    const pending = await custom({ name: 'Wookiee', creatorUserId: rebel.id, accepted: false });
    await expect(selectCrewSpecies(dataSource.manager, rebel.id, 7)).rejects.toThrow('kann nicht ausgewählt werden');
    await expect(selectCrewSpecies(dataSource.manager, rebel.id, foreignPrivate.id)).rejects.toThrow('kann nicht ausgewählt werden');
    await expect(selectCrewSpecies(dataSource.manager, rebel.id, pending.id)).rejects.toThrow('kann nicht ausgewählt werden');
    await selectCrewSpecies(dataSource.manager, rebel.id, shared.id);
  });

  it('links portraits only for accepted species with graphics, by gender and position', async () => {
    const species = await custom({ graphicsVersion: 2 });
    const member = { id: 1, gender: CrewGender.FEMALE, type: CrewType.CREWMAN, speciesId: species.id, species };
    expect(crewPortraitUrl(member, CrewType.SCIENCE)).toBe(`/api/crew-species/${species.id}/graphics/w3?v=2`);
    expect(crewPortraitUrl(member)).toBe(`/api/crew-species/${species.id}/graphics/w6?v=2`);
    expect(crewPortraitUrl({ ...member, species: { ...species, accepted: false } })).toBeNull();
    expect(crewPortraitUrl({ ...member, gender: CrewGender.DIVERSE })).toBeNull();
    const human = await dataSource.getRepository(CrewSpecies).findOneByOrFail({ id: 1 });
    expect(crewPortraitUrl({ ...member, speciesId: human.id, species: human })).toBeNull();
  });

  it('links catalog portraits from the assets for Pantorans, by gender and position', () => {
    const pantoran = { id: 3, gender: CrewGender.FEMALE, type: CrewType.CREWMAN, speciesId: 9 };
    expect(crewPortraitUrl(pantoran)).toBe('/assets/crew/pantoraner/w6.png');
    expect(crewPortraitUrl({ ...pantoran, gender: CrewGender.MALE }, CrewType.SECURITY)).toBe('/assets/crew/pantoraner/m2.png');
    expect(crewPortraitUrl(pantoran, CrewType.CAPTAIN)).toBe('/assets/crew/pantoraner/w1.png');
    expect(crewPortraitUrl({ ...pantoran, gender: CrewGender.DIVERSE })).toBeNull();
  });

  it('links droid portraits by position, one in five droids with the alternative picture', () => {
    const droid = { id: 11, gender: CrewGender.DIVERSE, type: CrewType.CREWMAN, speciesId: DROID_CREW_SPECIES_ID };
    expect(crewPortraitUrl(droid)).toBe('/assets/crew/droide/m6.png');
    expect(crewPortraitUrl(droid, CrewType.NAVIGATION)).toBe('/assets/crew/droide/m5.png');
    expect(crewPortraitUrl({ ...droid, id: 10 }, CrewType.SECURITY)).toBe('/assets/crew/droide/w2.png');
    expect(crewPortraitUrl({ ...droid, id: 10 }, CrewType.CAPTAIN)).toBe('/assets/crew/droide/w1.png');
  });
});
