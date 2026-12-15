import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { Buoy } from './entities/buoy.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { holdUsed, putInHold, stockInHold, takeFromHold } from './ship-hold';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { SpacecraftService } from './spacecraft.service';

const BUOY = 800000389;

describe('Ship hold (PostgreSQL)', () => {
  let db: DataSource;
  let ship: Spacecraft;

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(db);
    const owner = await createUser(db);
    const hull = await db.getRepository(ShipClassDef).save({ key: 'HOLD', name: 'Hold', category: 'SHIP', role: 'SCOUT' });
    const layer = await db.getRepository(Layer).save({ name: 'Hold', width: 1, height: 1 });
    const field = await db.getRepository(GalaxyField).save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: 1 });
    const location = await db.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id });
    ship = await db.getRepository(Spacecraft).save({
      name: 'Hauler',
      userId: owner.id,
      shipClassId: hull.id,
      locationId: location.id,
      energy: 10,
      cargoMax: 5,
    });
    await db.getRepository(SpacecraftModule).save({
      spacecraftId: ship.id,
      category: 'TORPEDO_BANK',
      moduleType: 'Launcher',
      integrity: 100,
      isActive: true,
    });
  });

  const within = <T>(work: (manager: DataSource['manager']) => Promise<T>) => db.transaction(work);
  const rows = () => db.getRepository(CargoItem).find({ where: { spacecraftId: ship.id }, order: { commodityId: 'ASC' } });

  it('stores, adds up, takes out and drops emptied rows', async () => {
    await within(async (manager) => {
      await putInHold(manager, ship.id, 800000353, 3);
      await putInHold(manager, ship.id, 800000353, 2);
      await putInHold(manager, ship.id, 800000363, 1);
      await putInHold(manager, ship.id, 800000374, 0);
    });
    expect(await holdUsed(db.manager, ship.id)).toBe(6);
    await within(async (manager) => {
      await takeFromHold(manager, ship.id, 800000353, 5);
      expect(await stockInHold(manager, ship.id, 800000353)).toBe(0);
    });
    expect(await rows()).toMatchObject([{ commodityId: 800000363, amount: 1 }]);
    expect(await holdUsed(db.manager, ship.id)).toBe(1);
  });

  it('refuses to take more than there is and keeps the goods', async () => {
    await within((manager) => putInHold(manager, ship.id, 800000353, 3));
    await expect(within((manager) => takeFromHold(manager, ship.id, 800000353, 4, 'zu wenig'))).rejects.toThrow('zu wenig');
    await expect(within((manager) => takeFromHold(manager, ship.id, 9, 1))).rejects.toThrow('Nicht genug Waren');
    await expect(within((manager) => takeFromHold(manager, ship.id, 5, -1))).rejects.toThrow('Invalid cargo amount');
    expect(await holdUsed(db.manager, ship.id)).toBe(3);
  });

  it('never hands out the same goods twice', async () => {
    await within((manager) => putInHold(manager, ship.id, 800000353, 3));
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => within((manager) => takeFromHold(manager, ship.id, 800000353, 1))),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(3);
    expect(await rows()).toEqual([]);
  });

  describe('buoys (STU DropBuoy/TakeBuoy)', () => {
    let service: SpacecraftService;
    const systems = (active: Record<string, boolean>) =>
      db.getRepository(Spacecraft).update(ship.id, {
        runtimeSystems: {
          ...Object.fromEntries(
            Object.entries(active).map(([key, value]) => [key, { active: value, integrity: 100, cooldown: 0 }]),
          ),
        },
      });

    beforeEach(() => {
      service = Object.assign(Object.create(SpacecraftService.prototype), {
        dataSource: db,
        buoyRepo: db.getRepository(Buoy),
        spacecraftRuntimeStateService: new SpacecraftRuntimeStateService(),
        messagingService: { sendSystem: jest.fn() },
        findOne: (id: number, userId: number) =>
          db.getRepository(Spacecraft).findOneOrFail({ where: { id, userId }, relations: ['modules'] }),
      });
    });

    it('spends a single buoy only once', async () => {
      await within((manager) => putInHold(manager, ship.id, BUOY, 1));
      const results = await Promise.allSettled([1, 2].map(() => service.dropBuoy(ship.id, ship.userId, 'Hier')));
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      expect(await db.getRepository(Buoy).count()).toBe(1);
      expect(await rows()).toEqual([]);
    });

    it('needs an intact torpedo launcher to drop one', async () => {
      await within((manager) => putInHold(manager, ship.id, BUOY, 1));
      await db.getRepository(SpacecraftModule).delete({ spacecraftId: ship.id });
      await expect(service.dropBuoy(ship.id, ship.userId, 'Hier')).rejects.toThrow('Torpedorampe');
      expect(await stockInHoldNow()).toBe(1);
    });
    const stockInHoldNow = () => within((manager) => stockInHold(manager, ship.id, BUOY));

    it('picks a buoy up once, even into a full hold', async () => {
      await within((manager) => putInHold(manager, ship.id, 800000353, 5));
      const buoy = await db
        .getRepository(Buoy)
        .save({ userId: ship.userId, spacecraftId: ship.id, locationId: ship.locationId!, text: 'Hier' });
      const results = await Promise.allSettled(
        [1, 2].map(() => service.pickUpBuoy(ship.id, buoy.id, ship.userId)),
      );
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      expect(await stockInHoldNow()).toBe(1);
    });

    it.each([
      ['SHIELDS', 'SHIELDS', 'Schilde und Tarnung'],
      ['CLOAK', 'SPECIAL', 'Schilde und Tarnung'],
      ['WARPDRIVE', 'HYPERDRIVE', 'Hyperantrieb'],
    ])('handles no buoy with active %s', async (system, category, message) => {
      await within((manager) => putInHold(manager, ship.id, BUOY, 1));
      const buoy = await db
        .getRepository(Buoy)
        .save({ userId: ship.userId, spacecraftId: ship.id, locationId: ship.locationId!, text: 'Hier' });
      await db.getRepository(SpacecraftModule).save({
        spacecraftId: ship.id,
        category,
        moduleType: system === 'CLOAK' ? 'Tarnvorrichtung' : 'Module',
        integrity: 100,
        isActive: true,
      });
      await systems({ [system]: true });
      await expect(service.dropBuoy(ship.id, ship.userId, 'Hier')).rejects.toThrow(message);
      await expect(service.pickUpBuoy(ship.id, buoy.id, ship.userId)).rejects.toThrow(message);
    });
  });
});
