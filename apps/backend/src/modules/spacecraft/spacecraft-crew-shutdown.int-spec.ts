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
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { SpacecraftBoardingService, TROOP_QUARTERS_MODULE_TYPE } from './spacecraft-boarding.service';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { TransferService } from './transfer.service';
import { CrewTransferService, NO_CREW_TRANSFERRED } from './crew-transfer.service';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';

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

    const notices = await run([own.id]);

    expect(notices).toEqual([
      { senderId: me.id, recipientId: other.id, body: 'Der auf die Ziel gerichtete Traktorstrahl wurde in Sektor 2|3 deaktiviert' },
    ]);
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
    const target = await ship(other, { name: 'Ziel' });
    const own = await ship(me, { tractoredShipId: target.id });
    const keep = await crew(me, { spacecraftId: own.id });
    const dismissed = await crew(me, { spacecraftId: own.id });
    expect(keep.id).not.toBe(dismissed.id);
    const messaging = { sendFromPlayer: jest.fn(async () => undefined) };

    await new DatabaseCrewService(dataSource, messaging as never, {} as never).dismiss(me.id, [dismissed.id]);

    expect((await reload(own.id)).runtimeSystems).toMatchObject({ SHIELDS: { active: false }, LIFE_SUPPORT: { active: true } });
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      me.id, other.id, 'Der auf die Ziel gerichtete Traktorstrahl wurde in Sektor 2|3 deaktiviert', 'SHIP',
    );
  });

  it('runs on the boarding path: a defender that loses its crew switches down', async () => {
    await dataSource.getRepository(User).update(me.id, { prestige: 1000 });
    const attacker = await ship(me, { name: 'Enterer', crewRequired: 1, runtimeSystems: { LIFE_SUPPORT: ALL_ON.LIFE_SUPPORT } });
    const target = await ship(other, { name: 'Opfer', crewRequired: 1, runtimeSystems: { LIFE_SUPPORT: ALL_ON.LIFE_SUPPORT, TRACTOR_BEAM: ALL_ON.TRACTOR_BEAM, CLOAK: { active: false, integrity: 100 } } });
    await dataSource.getRepository(SpacecraftModule).save({ spacecraftId: attacker.id, moduleType: TROOP_QUARTERS_MODULE_TYPE, category: 'SPECIAL' });
    await crew(me, { spacecraftId: attacker.id });
    await crew(other, { spacecraftId: target.id });
    await dataSource.getRepository(Spacecraft).update(attacker.id, { crew: 1 });
    await dataSource.getRepository(Spacecraft).update(target.id, { crew: 1 });
    const stub = { sendFromPlayer: jest.fn(async () => undefined), change: jest.fn(async () => undefined), enhanceSpacecraft: jest.fn(async () => undefined) };
    // Roll 0 always hits the defenders.
    const service = new SpacecraftBoardingService(dataSource, new SpacecraftRuntimeStateService(), stub as never, stub as never, stub as never, { integer: () => 0 }, []);

    const result = await service.board(attacker.id, target.id, me.id);

    expect(result).toMatchObject({ outcome: 'ATTACKER_VICTORY', defenderCrewAfter: 0 });
    expect((await reload(target.id)).runtimeSystems).toMatchObject({ LIFE_SUPPORT: { active: true }, TRACTOR_BEAM: { active: false } });
    expect((await reload(attacker.id)).runtimeSystems).toMatchObject({ LIFE_SUPPORT: { active: true } });
  });

  it('refuses ship-to-ship transfers below the minimum crew, so the giving ship keeps running (STU getBeamableTroopCount)', async () => {
    const running = { LIFE_SUPPORT: ALL_ON.LIFE_SUPPORT, TRACTOR_BEAM: ALL_ON.TRACTOR_BEAM };
    const from = await ship(me, { name: 'Geber', crew: 2, runtimeSystems: running });
    const to = await ship(me, { name: 'Nehmer', crew: 0, crewMax: 5, runtimeSystems: running });
    await crew(me, { spacecraftId: from.id });
    await crew(me, { spacecraftId: from.id });
    const interaction = { load: async () => ({ sourceCloaked: false, targetCloaked: false, targetOnVacation: false }) };
    const transfers = new TransferService(
      {} as never, {} as never, dataSource, {} as never, {} as never, {} as never, interaction as never,
    );
    const service = new CrewTransferService(dataSource, {} as never, transfers, {} as never);

    await expect(
      service.transfer(me.id, {
        source: { type: 'SHIP', id: from.id }, target: { type: 'SHIP', id: to.id }, isUnload: true, transferType: 'CREW', amount: 1,
      }),
    ).rejects.toThrow(NO_CREW_TRANSFERRED);

    expect((await reload(from.id)).runtimeSystems).toMatchObject({ LIFE_SUPPORT: { active: true }, TRACTOR_BEAM: { active: true } });
    expect(await dataSource.getRepository(CrewAssignment).countBy({ spacecraftId: from.id })).toBe(2);
  });

  it('runs on the colony transfer path: beaming crew down from the colony below minimum switches the ship down', async () => {
    const layerId = (await dataSource.getRepository(Layer).findOneByOrFail({ name: 'Kern' })).id;
    const system = await dataSource.getRepository(StarSystem).save({ name: 'Bespin', cx: 1, cy: 1, layerId, systemTypeId: 1 });
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const systemField = await dataSource.getRepository(SystemField).save({ starSystemId: system.id, sx: 2, sy: 3, fieldTypeId });
    const orbit = await dataSource.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId: systemField.id });
    const colony = await dataSource.getRepository(Colony).save({
      name: 'Wolkenstadt', userId: me.id, starSystemId: system.id, systemFieldId: systemField.id, posX: 2, posY: 3, colonyClassId: 800800001,
    } as Partial<Colony> as Colony);
    await dataSource.getRepository(ColonyChangeable).save({ colonyId: colony.id, isBlockaded: false, workers: 10 });
    // Shields block beaming (STU), so the ship runs everything else.
    const own = await ship(me, { locationId: orbit.id, crew: 2, runtimeSystems: { ...ALL_ON, SHIELDS: { active: false, integrity: 100 }, CLOAK: { active: false, integrity: 100 } } });
    await crew(me, { spacecraftId: own.id });
    await crew(me, { spacecraftId: own.id });
    const service = new CrewTransferService(dataSource, { getLocalCrewLimit: async () => 10 } as never, {} as never, {} as never);

    // STU: from the colony screen the ship is the target side, so it may drop below its minimum crew.
    await service.transfer(me.id, {
      source: { type: 'COLONY', id: colony.id }, target: { type: 'SHIP', id: own.id }, isUnload: false, transferType: 'CREW', amount: 1,
    });

    expect((await reload(own.id)).runtimeSystems).toMatchObject({ LIFE_SUPPORT: { active: true }, TRACTOR_BEAM: { active: false } });
  });
});
