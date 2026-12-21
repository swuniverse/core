import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemExploration } from '../starmap/entities/system-exploration.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import {
  CartographyPlan,
  CartographyPlanStatus,
} from './entities/cartography-plan.entity';
import { CartographyPlanService, systemTarget } from './cartography-plan.service';

describe('system cartography with an existing database entry (PostgreSQL)', () => {
  let dataSource: DataSource;
  let plans: CartographyPlanService;
  let userId: number;
  let systemId: number;
  let shipId: number;

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    plans = new CartographyPlanService(dataSource.getRepository(CartographyPlan));
  });
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    userId = (await createUser(dataSource)).id;
    const layer = await dataSource
      .getRepository(Layer)
      .save({ name: 'Kern', width: 10, height: 10 });
    systemId = (
      await dataSource.getRepository(StarSystem).save({
        name: 'Taris',
        layerId: layer.id,
        cx: 2,
        cy: 2,
        maxX: 1,
        maxY: 1,
        systemTypeId: 1,
      })
    ).id;
    const field = await dataSource
      .getRepository(SystemField)
      .save({ starSystemId: systemId, sx: 1, sy: 1, fieldTypeId: 1 });
    const location = await dataSource
      .getRepository(SpaceLocation)
      .findOneByOrFail({ systemFieldId: field.id });
    const shipClassId = (
      await dataSource.getRepository(ShipClassDef).save({
        key: 'SYSTEM_CARTOGRAPHER',
        name: 'Scout',
        category: 'SHIP',
        role: 'SCOUT',
      })
    ).id;
    shipId = (
      await dataSource.getRepository(Spacecraft).save({
        name: 'Kartograph',
        userId,
        shipClassId,
        locationId: location.id,
        runtimeSystems: {},
      })
    ).id;
  });

  it('charts the system without a second discovery when a legacy entry exists', async () => {
    // Legacy entry from entering the system before cartography existed.
    await dataSource
      .getRepository(SystemExploration)
      .save({ userId, starSystemId: systemId, discoverySource: null });
    await expect(plans.isSystemCharted(userId, systemId)).resolves.toBe(false);

    await plans.createPlan(userId, systemTarget(systemId), []);
    await plans.startFinalization(userId, systemTarget(systemId), shipId);
    for (let tick = 0; tick < 3; tick++) {
      await expect(plans.progressFinalization(shipId)).resolves.toMatchObject({
        completed: false,
      });
    }

    await expect(plans.getPlan(userId, systemTarget(systemId))).resolves.toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'INVALIDATED',
    });
    expect(await dataSource.getRepository(SystemExploration).count()).toBe(1);
    await expect(plans.isSystemCharted(userId, systemId)).resolves.toBe(true);
  });
});
