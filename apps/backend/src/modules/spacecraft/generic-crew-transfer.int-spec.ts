import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { TransferRequestDto } from '@swuniverse/shared';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyOrbitAssignment, ColonyOrbitAssignmentMode } from '../colony/entities/colony-orbit-assignment.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { GameDataService } from '../game-data/game-data.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { CrewTransferService, NO_CREW_TRANSFERRED } from './crew-transfer.service';
import { Fleet } from './entities/fleet.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { SpacecraftTakeover } from './entities/spacecraft-takeover.entity';
import { SpacecraftTakeoverService } from './spacecraft-takeover.service';
import { TransferService } from './transfer.service';

const RUNNING = {
  LIFE_SUPPORT: { active: true, integrity: 100 },
  SHIELDS: { active: false, integrity: 100 },
  TRACTOR_BEAM: { active: true, integrity: 100 },
};

describe('generic crew transfer (PostgreSQL, sc-WP-CREW-7, STU Transfer + TroopTransferStrategy)', () => {
  let dataSource: DataSource;
  let gameData: GameDataService;
  let me: User;
  let shipClassId: number;
  let orbitId: number;
  let colony: Colony;
  let service: CrewTransferService;
  let localLimit: number;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    gameData = new GameDataService(dataSource);
    await gameData.onModuleInit();
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    me = await createUser(dataSource, { username: 'me' });
    const layer = await dataSource.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const system = await dataSource.getRepository(StarSystem).save({ name: 'Bespin', cx: 1, cy: 1, layerId: layer.id, systemTypeId: 1 });
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const systemField = await dataSource.getRepository(SystemField).save({ starSystemId: system.id, sx: 2, sy: 3, fieldTypeId });
    orbitId = (await dataSource.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId: systemField.id })).id;
    colony = await dataSource.getRepository(Colony).save({
      name: 'Wolkenstadt', userId: me.id, starSystemId: system.id, systemFieldId: systemField.id, posX: 2, posY: 3, colonyClassId: 800800001,
    } as Partial<Colony> as Colony);
    await dataSource.getRepository(ColonyChangeable).save({ colonyId: colony.id, isBlockaded: false, workers: 10 });
    // Miranda-class rump 3101: CAPTAIN 1, COMMAND 1, SECURITY 1, TECHNICAL 2, NAVIGATION 1.
    const key = gameData.getShipClassDefs().find((def) => def.key === 'REBEL_CORVETTE_HAMMERHEAD')!.key;
    shipClassId = (
      (await dataSource.getRepository(ShipClassDef).findOneBy({ key })) ??
      (await dataSource.getRepository(ShipClassDef).save({ key, name: 'Miranda', category: 'ESCORT', role: 'PHASER' }))
    ).id;
    localLimit = 20;
    const interaction = { load: async () => ({ sourceCloaked: false, targetCloaked: false, targetOnVacation: false }) };
    const transfers = new TransferService({} as never, {} as never, dataSource, {} as never, gameData, {} as never, interaction as never);
    service = new CrewTransferService(dataSource, { getLocalCrewLimit: async () => localLimit } as never, transfers, gameData);
  });

  const ship = (values: Partial<Spacecraft> = {}) =>
    dataSource.getRepository(Spacecraft).save({
      name: 'Falke', userId: me.id, shipClassId, locationId: orbitId, runtimeSystems: RUNNING,
      hullMax: 100, crewRequired: 2, crewMax: 10, ...values,
    } as Partial<Spacecraft> as Spacecraft);
  const crew = async (place: Partial<CrewAssignment>, count = 1, slot: CrewType | null = null) => {
    for (let i = 0; i < count; i++) {
      const member = await dataSource.getRepository(Crew).save({ userId: me.id, name: `Crew ${Math.random()}` } as Crew);
      await dataSource.getRepository(CrewAssignment).save({ crewId: member.id, userId: me.id, slot, ...place } as CrewAssignment);
    }
  };
  const fromColony = (shipId: number, isUnload: boolean, amount: number): TransferRequestDto => ({
    source: { type: 'COLONY', id: colony.id }, target: { type: 'SHIP', id: shipId }, isUnload, transferType: 'CREW', amount,
  });
  const fromShip = (shipId: number, isUnload: boolean, amount: number): TransferRequestDto => ({
    source: { type: 'SHIP', id: shipId }, target: { type: 'COLONY', id: colony.id }, isUnload, transferType: 'CREW', amount,
  });
  const aboard = async (shipId: number) => {
    const rows = await dataSource.getRepository(CrewAssignment).findBy({ spacecraftId: shipId });
    return rows.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.slot ?? 'NULL']: (acc[row.slot ?? 'NULL'] ?? 0) + 1 }), {});
  };
  const reload = (id: number) => dataSource.getRepository(Spacecraft).findOneByOrFail({ id });

  it('beams colony crew aboard from the colony screen and staffs the positions (STU CrewCreator)', async () => {
    const falke = await ship({ crew: 0 });
    await crew({ colonyId: colony.id }, 8);

    const result = await service.transfer(me.id, fromColony(falke.id, true, 8));

    expect(result).toEqual({ amount: 8, message: 'Die Kolonie Wolkenstadt hat 8 Crewman zu der Falke transferiert.' });
    expect(await aboard(falke.id)).toEqual({ CAPTAIN: 1, COMMAND: 1, SECURITY: 1, TECHNICAL: 2, NAVIGATION: 1, CREWMAN: 2 });
    expect((await reload(falke.id)).crew).toBe(8);
    expect((await dataSource.getRepository(ColonyChangeable).findOneByOrFail({ colonyId: colony.id })).trainedCrew).toBe(0);
  });

  it('first crew beamed aboard a crewless new build switches the basic systems on', async () => {
    const off = { active: false, cooldown: 0, integrity: 100 };
    const falke = await ship({
      crew: 0,
      runtimeSystems: { LIFE_SUPPORT: off, COMPUTER: off, REACTOR: off, EPS: off, SHIELDS: off },
    });
    await crew({ colonyId: colony.id }, 3);

    await service.transfer(me.id, fromColony(falke.id, true, 3));

    expect((await reload(falke.id)).runtimeSystems).toMatchObject({
      LIFE_SUPPORT: { active: true }, COMPUTER: { active: true }, REACTOR: { active: true }, EPS: { active: true }, SHIELDS: { active: false },
    });
  });

  it('crew coming aboard ends a takeover of the ship (STU TroopTransferUtility)', async () => {
    const falke = await ship({ crew: 0 });
    await crew({ colonyId: colony.id }, 2);
    const pirate = await createUser(dataSource, { username: 'pirat' });
    const raider = await ship({ name: 'Raider', userId: pirate.id });
    await dataSource.getRepository(SpacecraftTakeover).save({
      attackerId: raider.id, targetId: falke.id, attackerUserId: pirate.id, targetUserId: me.id, prestigeCost: 14,
    });
    const prestige = { change: jest.fn(async () => undefined) };
    const messaging = { sendSystem: jest.fn(async () => undefined) };
    const takeovers = new SpacecraftTakeoverService(dataSource, prestige as never, messaging as never, {} as never, {} as never);
    const interaction = { load: async () => ({ sourceCloaked: false, targetCloaked: false, targetOnVacation: false }) };
    const transfers = new TransferService({} as never, {} as never, dataSource, {} as never, gameData, {} as never, interaction as never);
    const guarded = new CrewTransferService(
      dataSource, { getLocalCrewLimit: async () => localLimit } as never, transfers, gameData, undefined, undefined, takeovers,
    );

    await guarded.transfer(me.id, fromColony(falke.id, true, 2));

    expect(await dataSource.getRepository(SpacecraftTakeover).count()).toBe(0);
    expect(prestige.change).toHaveBeenCalledWith(pirate.id, 14, expect.any(String), expect.anything());
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      pirate.id,
      'Die Übernahme der Falke wurde abgebrochen, da das Schiff bemannt wurde. Das eingesetzte Ansehen wurde erstattet.',
      undefined, 'SHIP', { kind: 'SPACECRAFT', id: raider.id }, false, expect.anything(),
    );
  });

  it('caps the amount at the ship quarters and refuses when nothing can move', async () => {
    const falke = await ship({ crew: 0, crewMax: 3 });
    await crew({ colonyId: colony.id }, 5);

    expect((await service.transfer(me.id, fromColony(falke.id, true, 5))).amount).toBe(3);
    await expect(service.transfer(me.id, fromColony(falke.id, true, 1))).rejects.toThrow(NO_CREW_TRANSFERRED);
  });

  it('an undercrewed ship cannot pull crew itself (STU canTransfer: "Ungenügend Crew vorhanden")', async () => {
    const falke = await ship({ crew: 1 });
    await crew({ spacecraftId: falke.id }, 1);
    await crew({ colonyId: colony.id }, 3);

    await expect(service.transfer(me.id, fromShip(falke.id, false, 1))).rejects.toThrow('Ungenügend Crew vorhanden');
    expect((await service.transfer(me.id, fromColony(falke.id, true, 1))).amount).toBe(1);
  });

  it('from the ship screen the minimum crew stays aboard, crewmen leave first', async () => {
    const falke = await ship({ crew: 4 });
    await crew({ spacecraftId: falke.id }, 1, CrewType.CAPTAIN);
    await crew({ spacecraftId: falke.id }, 1, CrewType.NAVIGATION);
    await crew({ spacecraftId: falke.id }, 2, CrewType.CREWMAN);

    const quote = await service.quote(me.id, fromShip(falke.id, true, 0));
    expect(quote).toMatchObject({ available: true, maximum: 2, source: { type: 'SHIP', crew: 4, minimum: 2 }, target: { type: 'COLONY' } });
    const result = await service.transfer(me.id, fromShip(falke.id, true, 9));

    expect(result).toEqual({ amount: 2, message: 'Die Falke hat 2 Crewman zu der Kolonie Wolkenstadt transferiert.' });
    expect(await aboard(falke.id)).toEqual({ CAPTAIN: 1, NAVIGATION: 1 });
    expect((await reload(falke.id)).runtimeSystems).toMatchObject({ TRACTOR_BEAM: { active: true } });
  });

  it('from the colony screen the ship can be emptied and shuts down', async () => {
    const falke = await ship({ crew: 2 });
    await crew({ spacecraftId: falke.id }, 2, CrewType.CREWMAN);

    const result = await service.transfer(me.id, fromColony(falke.id, false, 2));

    expect(result).toEqual({ amount: 2, message: 'Die Kolonie Wolkenstadt hat 2 Crewman von der Falke transferiert.' });
    const after = await reload(falke.id);
    expect(after.crew).toBe(0);
    expect(after.runtimeSystems).toMatchObject({ LIFE_SUPPORT: { active: true }, TRACTOR_BEAM: { active: false } });
    expect(await dataSource.getRepository(CrewAssignment).countBy({ colonyId: colony.id })).toBe(2);
  });

  it('caps beaming down at the free colony crew space, in the quote and the action', async () => {
    localLimit = 1;
    const falke = await ship({ crew: 3, crewRequired: 0 });
    await crew({ spacecraftId: falke.id }, 3, CrewType.CREWMAN);

    expect((await service.quote(me.id, fromColony(falke.id, false, 0))).maximum).toBe(1);
    expect((await service.transfer(me.id, fromColony(falke.id, false, 3))).amount).toBe(1);
  });

  it('checks shields with the STU text of each side, blockade and the orbit', async () => {
    const shielded = await ship({ crew: 2, runtimeSystems: { ...RUNNING, SHIELDS: { active: true, integrity: 100 } } });
    await crew({ spacecraftId: shielded.id }, 2);
    await crew({ colonyId: colony.id }, 2);
    await expect(service.transfer(me.id, fromShip(shielded.id, true, 1))).rejects.toThrow('Die Schilde sind aktiviert');
    await expect(service.transfer(me.id, fromColony(shielded.id, true, 1))).rejects.toThrow('Das Ziel hat die Schilde aktiviert');

    const layerId = (await dataSource.getRepository(Layer).findOneByOrFail({ name: 'Kern' })).id;
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const open = await dataSource.getRepository(GalaxyField).save({ layerId, cx: 4, cy: 4, fieldTypeId });
    const elsewhere = await ship({ crew: 0, locationId: (await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: open.id })).id });
    await expect(service.transfer(me.id, fromColony(elsewhere.id, true, 1))).rejects.toThrow('Das Schiff muss sich im Orbit einer Kolonie befinden');

    const enemy = await createUser(dataSource, { username: 'enemy' });
    const blocker = await ship({ userId: enemy.id, name: 'Blocker' });
    const fleet = await dataSource.getRepository(Fleet).save({ name: 'Blockade', userId: enemy.id, leaderId: blocker.id });
    await dataSource.getRepository(ColonyOrbitAssignment).save({
      colonyId: colony.id, spacecraftId: blocker.id, fleetId: fleet.id, mode: ColonyOrbitAssignmentMode.BLOCKADE,
    });
    const falke = await ship({ crew: 0 });
    await expect(service.transfer(me.id, fromColony(falke.id, true, 1))).rejects.toThrow('Die Kolonie wird blockiert.');
  });

  it('moves crew between own ships through the same strategy, the source keeping its minimum', async () => {
    const giver = await ship({ name: 'Geber', crew: 3, locationId: orbitId });
    const taker = await ship({ name: 'Nehmer', crew: 0, locationId: orbitId });
    await crew({ spacecraftId: giver.id }, 3, CrewType.CREWMAN);

    const result = await service.transfer(me.id, {
      source: { type: 'SHIP', id: giver.id }, target: { type: 'SHIP', id: taker.id }, isUnload: true, transferType: 'CREW', amount: 3,
    });

    expect(result).toEqual({ amount: 1, message: 'Die Geber hat 1 Crewman zu der Nehmer transferiert.' });
    expect((await reload(giver.id)).crew).toBe(2);
    expect((await reload(taker.id)).crew).toBe(1);
  });

  it('hides a blocked foreign target in the quote', async () => {
    const enemy = await createUser(dataSource, { username: 'fremd' });
    const own = await ship({ crew: 3, crewRequired: 0, locationId: orbitId });
    const cloaked = await ship({ userId: enemy.id, name: 'Schatten', crew: 4, locationId: orbitId, runtimeSystems: { ...RUNNING, CLOAK: { active: true, integrity: 100 } } });
    const interaction = { load: async () => ({ sourceCloaked: false, targetCloaked: true, targetOnVacation: false }) };
    const transfers = new TransferService({} as never, {} as never, dataSource, {} as never, gameData, {} as never, interaction as never);
    const guarded = new CrewTransferService(dataSource, { getLocalCrewLimit: async () => localLimit } as never, transfers, gameData);

    const quote = await guarded.quote(me.id, { source: { type: 'SHIP', id: own.id }, target: { type: 'SHIP', id: cloaked.id }, isUnload: true, transferType: 'CREW' });

    expect(quote).toMatchObject({ available: false, maximum: 0, target: { name: 'Unbekannt', crew: 0, capacity: 0 } });
  });

  it('refuses colony to colony (STU getAllowedTransferSources)', async () => {
    await expect(
      service.transfer(me.id, { source: { type: 'COLONY', id: colony.id }, target: { type: 'COLONY', id: colony.id }, isUnload: true, transferType: 'CREW', amount: 1 }),
    ).rejects.toThrow('unallowed transfer source!');
  });

  it('management and disassembly skip the beam checks and report 0 instead of failing', async () => {
    const shielded = await ship({ crew: 2, runtimeSystems: { ...RUNNING, SHIELDS: { active: true, integrity: 100 } } });
    await crew({ spacecraftId: shielded.id }, 2, CrewType.CREWMAN);
    const loaded = await reload(shielded.id);
    const colonyLoaded = await dataSource.getRepository(Colony).findOneOrFail({ where: { id: colony.id }, relations: ['changeable', 'fields'] });
    const command = { source: { type: 'COLONY' as const, colony: colonyLoaded }, target: { type: 'SHIP' as const, ship: loaded }, isUnload: false };

    expect(await service.transferInManager(dataSource.manager, me.id, { ...command, amount: 2 })).toMatchObject({ amount: 2 });
    expect(loaded.crew).toBe(0);
    expect(await service.transferInManager(dataSource.manager, me.id, { ...command, amount: 1 })).toEqual({ amount: 0, message: NO_CREW_TRANSFERRED });
  });

  describe('individual crewmen (STU "Einzelne Crewman transferieren", sc-WP-CREW-9)', () => {
    const member = async (place: Partial<CrewAssignment>, slot: CrewType | null = null) => {
      const row = await dataSource.getRepository(Crew).save({ userId: me.id, name: `Crew ${Math.random()}` } as Crew);
      await dataSource.getRepository(CrewAssignment).save({ crewId: row.id, userId: me.id, slot, ...place } as CrewAssignment);
      return row.id;
    };
    const selected = (shipId: number, picks: Array<{ crewId: number; slot: string | null }>): TransferRequestDto => ({
      ...fromColony(shipId, true, picks.length),
      crew: picks as TransferRequestDto['crew'],
    });
    const slotOf = async (crewId: number) => dataSource.getRepository(CrewAssignment).findOneByOrFail({ crewId });

    it('quotes both sides with crew cards and the ship positions', async () => {
      const falke = await ship({ crew: 0 });
      await member({ colonyId: colony.id });

      const quote = await service.quote(me.id, fromColony(falke.id, true, 0));

      expect(quote.source).toMatchObject({ type: 'COLONY', positions: [], planet: { classId: 800800001 } });
      expect(quote.source.members).toHaveLength(1);
      expect(quote.target.members).toEqual([]);
      expect(quote.target.positions).toContainEqual({ slot: 'CAPTAIN', target: 1 });
      expect(quote.target.positions).toContainEqual({ slot: 'CREWMAN', target: null });
    });

    it('moves chosen crewmen onto chosen positions, the rest is staffed, both directions in one action', async () => {
      const falke = await ship({ crew: 1, crewRequired: 0 });
      const back = await member({ spacecraftId: falke.id }, CrewType.CREWMAN);
      const captain = await member({ colonyId: colony.id });
      const auto = await member({ colonyId: colony.id });

      const result = await service.transfer(me.id, selected(falke.id, [
        { crewId: captain, slot: 'NAVIGATION' },
        { crewId: auto, slot: null },
        { crewId: back, slot: null },
      ]));

      expect(result).toEqual({
        amount: 3,
        message: 'Die Kolonie Wolkenstadt hat 2 Crewman zu der Falke transferiert. Die Kolonie Wolkenstadt hat 1 Crewman von der Falke transferiert.',
      });
      expect(await slotOf(captain)).toMatchObject({ spacecraftId: falke.id, slot: CrewType.NAVIGATION });
      expect(await slotOf(auto)).toMatchObject({ spacecraftId: falke.id, slot: CrewType.CAPTAIN });
      expect(await slotOf(back)).toMatchObject({ colonyId: colony.id, spacecraftId: null, slot: null });
      expect((await reload(falke.id)).crew).toBe(2);
      expect((await dataSource.getRepository(ColonyChangeable).findOneByOrFail({ colonyId: colony.id })).trainedCrew).toBe(1);
    });

    it('refuses a taken position, missing quarters, the minimum crew of the acting ship and unknown crew', async () => {
      const falke = await ship({ crew: 1, crewMax: 2 });
      await member({ spacecraftId: falke.id }, CrewType.CAPTAIN);
      const a = await member({ colonyId: colony.id });
      const b = await member({ colonyId: colony.id });

      await expect(service.transfer(me.id, selected(falke.id, [{ crewId: a, slot: 'CAPTAIN' }]))).rejects.toThrow(
        'Der Posten Kommandierender Offizier ist bereits besetzt',
      );
      await expect(service.transfer(me.id, selected(falke.id, [{ crewId: a, slot: null }, { crewId: b, slot: null }]))).rejects.toThrow(
        'Kein Platz für die Crew auf der Falke',
      );
      await expect(service.transfer(me.id, selected(falke.id, [{ crewId: 999999, slot: null }]))).rejects.toThrow('Crewmitglied nicht gefunden');

      const onBoard = (await dataSource.getRepository(CrewAssignment).findOneByOrFail({ spacecraftId: falke.id })).crewId;
      await expect(
        service.transfer(me.id, { ...fromShip(falke.id, true, 1), crew: [{ crewId: onBoard, slot: null }] }),
      ).rejects.toThrow('Ungenügend Crew vorhanden');
    });
  });
});
