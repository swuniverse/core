import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { DatabaseCrewService } from '../database/database-crew.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft, SpacecraftKind } from './entities/spacecraft.entity';
import { shutdownSystemsBelowMinimumCrew } from './spacecraft-crew-shutdown';

const ALL_ON = {
  LIFE_SUPPORT: { active: true, integrity: 100 },
  SHIELDS: { active: true, integrity: 100 },
  CLOAK: { active: true, integrity: 100 },
  TRACTOR_BEAM: { active: true, integrity: 100 },
  TRACKER: { active: true, integrity: 100, targetId: 5, ticksRemaining: 10 },
};

describe('shutdownSystemsBelowMinimumCrew (PostgreSQL, sc-AUD-29)', () => {
  let dataSource: DataSource;
  let me: User;
  let other: User;
  let shipClassId: number;
  let locationId: number;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    me = await createUser(dataSource, { username: 'me' });
    other = await createUser(dataSource, { username: 'other' });
    const layer = await dataSource.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await dataSource.getRepository(GalaxyField).save({ layerId: layer.id, cx: 2, cy: 3, fieldTypeId });
    locationId = (await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
    shipClassId = (
      await dataSource.getRepository(ShipClassDef).save({ key: 'TEST_FRIGATE', name: 'Fregatte', category: 'FRIGATE', role: 'ESCORT' })
    ).id;
  });

  const ship = (user: User, values: Partial<Spacecraft> = {}) =>
    dataSource.getRepository(Spacecraft).save({
      name: 'Schiff', userId: user.id, shipClassId, locationId, runtimeSystems: ALL_ON,
      hullMax: 100, crewRequired: 2, ...values,
    } as Partial<Spacecraft> as Spacecraft);
  const crew = async (owner: User, place: Partial<CrewAssignment>, slot: CrewType | null = CrewType.CREWMAN) => {
    const member = await dataSource.getRepository(Crew).save({ userId: owner.id, name: `Crew ${Math.random()}` } as Crew);
    await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId: owner.id, slot, ...place } as CrewAssignment);
    return member;
  };
  const run = (ids: number[]) =>
    dataSource.transaction((manager) => shutdownSystemsBelowMinimumCrew(manager, ids));
  const reload = (id: number) => dataSource.getRepository(Spacecraft).findOneByOrFail({ id });

  it('switches everything off except life support and releases the tractor beam below minimum crew', async () => {
    const target = await ship(other, { name: 'Ziel' });
    const own = await ship(me, { tractoredShipId: target.id });
    await crew(me, { spacecraftId: own.id });

    await run([own.id]);

    const after = await reload(own.id);
    expect(after.runtimeSystems).toMatchObject({
      LIFE_SUPPORT: { active: true },
      SHIELDS: { active: false },
      CLOAK: { active: false },
      TRACTOR_BEAM: { active: false },
      TRACKER: { active: false, targetId: null },
    });
    expect(after.tractoredShipId).toBeNull();
  });

  it('leaves systems running while the crew meets the minimum', async () => {
    const own = await ship(me);
    await crew(me, { spacecraftId: own.id });
    await crew(me, { spacecraftId: own.id });

    await run([own.id]);

    expect((await reload(own.id)).runtimeSystems).toMatchObject({ SHIELDS: { active: true }, CLOAK: { active: true } });
  });

  it('counts only the owner’s crew on a station', async () => {
    const station = await ship(me, { kind: SpacecraftKind.STATION, crewRequired: 1 });
    await crew(other, { spacecraftId: station.id });

    await run([station.id]);
    expect((await reload(station.id)).runtimeSystems).toMatchObject({ SHIELDS: { active: false } });

    const friendly = await ship(me, { kind: SpacecraftKind.STATION, crewRequired: 1 });
    await crew(me, { spacecraftId: friendly.id });
    await crew(other, { spacecraftId: friendly.id });
    await run([friendly.id]);
    expect((await reload(friendly.id)).runtimeSystems).toMatchObject({ SHIELDS: { active: true } });
  });

  it('runs on the dismiss path: releasing crew below minimum switches the ship down', async () => {
    const own = await ship(me);
    const keep = await crew(me, { spacecraftId: own.id });
    const dismissed = await crew(me, { spacecraftId: own.id });
    expect(keep.id).not.toBe(dismissed.id);

    await new DatabaseCrewService(dataSource).dismiss(me.id, [dismissed.id]);

    expect((await reload(own.id)).runtimeSystems).toMatchObject({ SHIELDS: { active: false }, LIFE_SUPPORT: { active: true } });
  });
});
