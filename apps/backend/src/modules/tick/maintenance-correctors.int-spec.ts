import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { ColonyStatsService } from '../colony/colony-stats.service';
import { STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS } from '../colonization/colonization.service';
import { MessagingService } from '../messaging/messaging.service';
import { SpacecraftService } from '../spacecraft/spacecraft.service';
import { SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import { ColonyCorrectorMaintenanceService } from './colony-corrector-maintenance.service';
import { CorruptFleetMaintenanceService } from './corrupt-fleet-maintenance.service';
import {
  NOOBZONE_WARNING_AGE_MS,
  NoobzoneInformationMaintenanceService,
} from './noobzone-information-maintenance.service';
import { SpacecraftCorrectorMaintenanceService } from './spacecraft-corrector-maintenance.service';

const HOUR = 60 * 60 * 1000;

describe('maintenance handlers sh-AUD-11b (PostgreSQL)', () => {
  let source: DataSource;
  const now = new Date('2026-12-01T02:00:00Z');
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  const messaging = () =>
    new MessagingService(
      source.getRepository('Message') as never,
      source.getRepository('User') as never,
      {} as never,
      { emitToUser: () => undefined } as never,
      {} as never,
    );
  const messagesOf = async (recipientId: number) =>
    (await source.getRepository('Message').find({ where: { recipientId }, order: { id: 'ASC' } })).map(
      (message) => message.body as string,
    );

  async function shipLocation(userId: number) {
    const layer = await source.getRepository('Layer').save({ name: `L${userId}`, width: 5, height: 5 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source
      .getRepository('GalaxyField')
      .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    return (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id as number;
  }

  describe('colony-corrector', () => {
    const BUILDINGS: Record<number, object> = {
      800300535: { bevUse: 0, bevPro: 40, epsProc: 0, production: [], bonuses: {} },
      800300537: { bevUse: 15, bevPro: 0, epsProc: 0, production: [], bonuses: {} },
    };
    const gameData = {
      getBuilding: (id: number) => BUILDINGS[id],
      getBuildingFunctions: () => [],
      getCommodity: () => undefined,
      getColonyClass: () => undefined,
      getBuildingFunction: () => undefined,
      getCategoriesForTerrainTile: () => [],
    };

    async function colony(changeable: { workers: number; workless: number; maxPopulation: number }) {
      const user = await createUser(source);
      const { id } = await source.getRepository('Colony').save({
        userId: user.id,
        name: `Kolonie ${user.id}`,
        colonyClassId: 800800001,
        population: changeable.workers + changeable.workless,
        populationMax: changeable.maxPopulation,
      });
      await source.getRepository('ColonyChangeable').save({ colonyId: id, maxEnergy: 100, maxStorage: 1000, ...changeable });
      await source.getRepository('ColonyField').save([
        { colonyId: id, fieldIndex: 0, fieldType: 801000001, layer: 'SURFACE', buildingId: 800300535, isActive: true },
        { colonyId: id, fieldIndex: 1, fieldType: 801000001, layer: 'SURFACE', buildingId: 800300537, isActive: true },
        { colonyId: id, fieldIndex: 2, fieldType: 801000001, layer: 'SURFACE', buildingId: 800300537, isActive: false },
      ]);
      return id as number;
    }

    it('corrects drifted workers and housing from the active buildings and leaves correct colonies alone', async () => {
      const drifted = await colony({ workers: 30, workless: 5, maxPopulation: 70 });
      const correct = await colony({ workers: 15, workless: 10, maxPopulation: 40 });
      const handler = new ColonyCorrectorMaintenanceService(source, new ColonyStatsService(gameData as never));

      await expect(handler.run()).resolves.toBe('1 Kolonien korrigiert');

      const stats = (colonyId: number) =>
        source.getRepository('ColonyChangeable').findOneByOrFail({ colonyId });
      expect(await stats(drifted)).toMatchObject({ workers: 15, workless: 20, maxPopulation: 40 });
      expect(await source.getRepository('Colony').findOneByOrFail({ id: drifted })).toMatchObject({
        population: 35,
        populationMax: 40,
      });
      expect(await stats(correct)).toMatchObject({ workers: 15, workless: 10, maxPopulation: 40 });
      await expect(handler.run()).resolves.toBe('0 Kolonien korrigiert');
    });
  });

  describe('spacecraft-corrector', () => {
    it('re-applies hull values, caps running values without refilling, and skips intact ships', async () => {
      const user = await createUser(source);
      const locationId = await shipLocation(user.id);
      const shipClass = await source.getRepository('ShipClassDef').save({
        key: 'KORREKTUR', name: 'Korrektur', category: 'SHIP', role: 'SHIP',
        hullBase: 200, shieldBase: 80, epsBase: 60, crewMax: 10,
      });
      const stats = new SpacecraftStatsService({ getAllModules: () => [] } as never, source);
      const ship = async (overrides: Record<string, number>) => {
        const draft = source.getRepository('Spacecraft').create({
          name: 'Schiff', userId: user.id, shipClassId: shipClass.id, locationId, buildPlanId: 1, runtimeSystems: {},
          hull: 200, shields: 80, energy: 60, crew: 10, battery: 0, reactorFuel: 0,
        });
        stats.applyStats(draft as never, shipClass as never);
        return (await source.getRepository('Spacecraft').save({ ...draft, ...overrides })).id as number;
      };
      const drifted = await ship({ hullMax: 500, hull: 450, shieldsMax: 120, shields: 30, energy: 10 });
      const intact = await ship({});
      const handler = new SpacecraftCorrectorMaintenanceService(source, stats);

      await expect(handler.run()).resolves.toBe('1 Spacecraft korrigiert');

      expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: drifted })).toMatchObject({
        hullMax: 200, hull: 200, shieldsMax: 80, shields: 30, energyMax: 60, energy: 10,
      });
      expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: intact })).toMatchObject({
        hullMax: 200, hull: 200, shields: 80,
      });
    });

    it('uses the installed modules as built, so combat damage does not lower the maxima (STU applies buildplan modules)', async () => {
      const user = await createUser(source);
      const locationId = await shipLocation(user.id);
      const shipClass = await source.getRepository('ShipClassDef').save({
        key: 'PANZER', name: 'Panzer', category: 'SHIP', role: 'SHIP', hullBase: 200, crewMax: 10,
      });
      const plating = { name: 'Panzerung', category: 'HULL', public: { baseHullPoints: 50 }, secret: {} };
      const stats = new SpacecraftStatsService({ getAllModules: () => [plating] } as never, source);
      const intactModule = { moduleType: 'Panzerung', category: 'HULL', level: 1, integrity: 100, isActive: true };
      const draft = source.getRepository('Spacecraft').create({
        name: 'Schiff', userId: user.id, shipClassId: shipClass.id, locationId, buildPlanId: 1, runtimeSystems: {},
        hull: 300, shields: 0, energy: 0, crew: 10, battery: 0, reactorFuel: 0,
      });
      stats.applyStats(draft as never, shipClass as never, [intactModule] as never);
      const { id } = await source.getRepository('Spacecraft').save(draft);
      await source.getRepository('SpacecraftModule').save({ ...intactModule, spacecraftId: id, integrity: 0, isActive: false });

      await expect(new SpacecraftCorrectorMaintenanceService(source, stats).run()).resolves.toBe('0 Spacecraft korrigiert');
      expect(await source.getRepository('Spacecraft').findOneByOrFail({ id })).toMatchObject({ hullMax: 300, hull: 300 });

      // New game data raises the maximum: the hull grows with it and keeps its share of damage.
      await source.getRepository('Spacecraft').update(id, { hull: 150 });
      plating.public.baseHullPoints = 100;
      await expect(new SpacecraftCorrectorMaintenanceService(source, stats).run()).resolves.toBe('1 Spacecraft korrigiert');
      expect(await source.getRepository('Spacecraft').findOneByOrFail({ id })).toMatchObject({ hullMax: 400, hull: 200 });
    });
  });

  describe('corrupt-fleets', () => {
    it('dissolves empty and overcrewed player fleets, notifies the owner, keeps valid and NPC fleets', async () => {
      const owner = await createUser(source);
      const npc = await createUser(source, { isNpc: true });
      const locationId = await shipLocation(owner.id);
      const shipClass = await source.getRepository('ShipClassDef').save({ key: 'FLOTTE', name: 'Flotte', category: 'SHIP', role: 'SHIP' });
      const fleetWith = async (userId: number, name: string, crews: number[]) => {
        const fleet = await source.getRepository('Fleet').save({ name, userId, leaderId: 0 });
        const ships = await source.getRepository('Spacecraft').save(
          crews.map((crewRequired) => ({
            name: `${name} ${crewRequired}`, userId, shipClassId: shipClass.id, locationId,
            runtimeSystems: {}, crewRequired, fleetId: fleet.id,
          })),
        );
        if (ships.length) await source.getRepository('Fleet').update(fleet.id, { leaderId: ships[0].id });
        return { fleetId: fleet.id as number, shipIds: ships.map((ship) => ship.id as number) };
      };
      await fleetWith(owner.id, 'Leer', []);
      const overcrewed = await fleetWith(owner.id, 'Überfüllt', [60, 41]);
      const valid = await fleetWith(owner.id, 'Gültig', [60, 40]);
      const npcFleet = await fleetWith(npc.id, 'Piraten', [80, 80]);
      const spacecraft = Object.assign(Object.create(SpacecraftService.prototype), { dataSource: source }) as SpacecraftService;
      const handler = new CorruptFleetMaintenanceService(source, spacecraft, messaging());

      await expect(handler.run()).resolves.toBe('2 defekte Flotten aufgelöst');

      const fleets = (await source.getRepository('Fleet').find({ order: { id: 'ASC' } })).map((fleet) => fleet.id);
      expect(fleets).toEqual([valid.fleetId, npcFleet.fleetId]);
      const fleetIds = await source.getRepository('Spacecraft').find({ where: overcrewed.shipIds.map((id) => ({ id })) });
      expect(fleetIds.map((ship) => ship.fleetId)).toEqual([null, null]);
      expect(await messagesOf(owner.id)).toEqual([
        'Die Flotte Leer enthielt keine Schiffe und wurde aufgelöst.',
        'Die Flotte Überfüllt überschritt das Limit von 100 Crew pro Flotte und wurde aufgelöst. Die Schiffe bleiben einzeln erhalten.',
      ]);
      expect(await messagesOf(npc.id)).toEqual([]);
    });
  });

  describe('user-information', () => {
    async function playerWithColony(ageMs: number, noobzone: boolean) {
      const user = await createUser(source);
      await source.getRepository('User').update(user.id, { createdAt: new Date(now.getTime() - ageMs) });
      const layer = await source
        .getRepository('Layer')
        .save({ name: noobzone ? `Siedlerzone ${user.id}` : `Kernwelten ${user.id}`, width: 5, height: 5, isNoobzone: noobzone });
      const system = await source
        .getRepository('StarSystem')
        .save({ name: `System ${user.id}`, cx: 1, cy: 1, layerId: layer.id, systemTypeId: 1 });
      await source
        .getRepository('Colony')
        .save({ userId: user.id, name: `Kolonie ${user.id}`, colonyClassId: 800800001, starSystemId: system.id });
      return user.id;
    }

    it('sends each notice once to Noobzone colonists inside the day window only', async () => {
      const warned = await playerWithColony(NOOBZONE_WARNING_AGE_MS + HOUR, true);
      const closed = await playerWithColony(STARTER_NOOBZONE_MAX_ACCOUNT_AGE_MS + 23 * HOUR, true);
      const tooYoung = await playerWithColony(NOOBZONE_WARNING_AGE_MS - HOUR, true);
      const dayLate = await playerWithColony(NOOBZONE_WARNING_AGE_MS + 25 * HOUR, true);
      const elsewhere = await playerWithColony(NOOBZONE_WARNING_AGE_MS + HOUR, false);
      const handler = new NoobzoneInformationMaintenanceService(source, messaging());

      await handler.run(now);
      await handler.run(now);

      expect(NOOBZONE_WARNING_AGE_MS).toBe(120 * 24 * HOUR);
      expect(await messagesOf(warned)).toEqual([
        `Du bist jetzt seit 120 Tagen in der Galaxis unterwegs. Deine Fraktion gestattet dir noch 30 Tage, neue Kolonien in der Noobzone Siedlerzone ${warned} zu gründen. Halte schon einmal Ausschau nach Kolonien in anderen Sektoren. Deine bestehenden Kolonien bleiben natürlich erhalten, solange du sie nicht aufgibst.`,
      ]);
      expect(await messagesOf(closed)).toEqual([
        `Du kannst ab sofort keine neuen Kolonien mehr in der Noobzone Siedlerzone ${closed} gründen. Deine bestehenden Kolonien bleiben erhalten, bis du sie aufgibst.`,
      ]);
      for (const id of [tooYoung, dayLate, elsewhere]) expect(await messagesOf(id)).toEqual([]);
    });
  });
});
