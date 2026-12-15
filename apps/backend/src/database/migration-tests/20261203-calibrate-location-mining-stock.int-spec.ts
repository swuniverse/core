import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  resetDatabase,
} from '../../testing/integration/database';
import { CalibrateLocationMiningStock1796295600000 } from '../migrations/20261203110000-calibrate-location-mining-stock';

/** sc-AUD-12b: field types carry their stock per commodity; existing stocks are capped, never raised. */
describe('calibrate location mining stock migration (PostgreSQL)', () => {
  let source: DataSource;
  const migration = new CalibrateLocationMiningStock1796295600000();
  const run = async (direction: 'up' | 'down') => {
    const runner = source.createQueryRunner();
    try {
      await migration[direction](runner);
    } finally {
      await runner.release();
    }
  };

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => {
    await resetDatabase(source);
  });
  afterAll(async () => {
    // Field types survive resetDatabase; leave them migrated for later suites.
    await run('up');
    await source?.destroy();
  });

  async function fieldOfType(key: string, resources: unknown[], cx: number) {
    const [type] = await source.query(
      `INSERT INTO galaxy_field_types (key, name, "miningResources") VALUES ($1, $1, $2::jsonb) RETURNING id`,
      [key, JSON.stringify(resources)],
    );
    const [layer] = await source.query(
      `INSERT INTO layers (name, width, height, "isHidden") VALUES ($1, 5, 5, false) RETURNING id`,
      [`Layer ${key}`],
    );
    const [field] = await source.query(
      `INSERT INTO galaxy_fields ("layerId", cx, cy, "fieldTypeId") VALUES ($1, $2, 1, $3) RETURNING id`,
      [layer.id, cx, type.id],
    );
    const [location] = await source.query(
      `SELECT id FROM space_locations WHERE "galaxyFieldId" = $1`,
      [field.id],
    );
    return { typeId: type.id as number, locationId: location.id as number };
  }

  async function stock(
    locationId: number,
    commodityId: number,
    actualAmount: number,
    maxAmount: number,
    depletedAt: Date | null = null,
  ) {
    await source.query(
      `INSERT INTO location_mining ("locationId", "commodityId", "actualAmount", "maxAmount", "depletedAt") VALUES ($1, $2, $3, $4, $5)`,
      [locationId, commodityId, actualAmount, maxAmount, depletedAt],
    );
  }

  const rows = async (locationId: number) =>
    (
      await source.query(
        `SELECT "commodityId", "actualAmount", "maxAmount", "depletedAt" FROM location_mining WHERE "locationId" = $1 ORDER BY "commodityId"`,
        [locationId],
      )
    ).map((row: { depletedAt: Date | null }) => ({
      ...row,
      depletedAt: row.depletedAt ? 'set' : null,
    }));

  it('adds 10 000 as stock to every field type resource and keeps configured ones', async () => {
    const plain = await fieldOfType(
      'TEST_PLAIN',
      [{ commodityId: 800000146, rate: 100 }],
      1,
    );
    const configured = await fieldOfType(
      'TEST_CONFIGURED',
      [
        { commodityId: 800000206, rate: 40, maxStock: 500 },
        { commodityId: 800000219, rate: 50 },
      ],
      2,
    );

    await run('up');
    await run('up');

    const types = new Map<number, unknown>(
      (
        await source.query(
          `SELECT id, "miningResources" FROM galaxy_field_types WHERE id IN ($1, $2)`,
          [plain.typeId, configured.typeId],
        )
      ).map((row: { id: number; miningResources: unknown }) => [
        row.id,
        row.miningResources,
      ]),
    );
    expect(types.get(plain.typeId)).toEqual([
      { commodityId: 800000146, rate: 100, maxStock: 10_000 },
    ]);
    expect(types.get(configured.typeId)).toEqual([
      { commodityId: 800000206, rate: 40, maxStock: 500 },
      { commodityId: 800000219, rate: 50, maxStock: 10_000 },
    ]);

    await run('down');
    expect(
      (
        await source.query(
          `SELECT "miningResources" FROM galaxy_field_types WHERE id = $1`,
          [configured.typeId],
        )
      )[0].miningResources,
    ).toEqual([
      { commodityId: 800000206, rate: 40 },
      { commodityId: 800000219, rate: 50 },
    ]);
  });

  it('caps stocks above the field type stock, keeps lower ones and leaves commodities the type lacks', async () => {
    const field = await fieldOfType(
      'TEST_CAP',
      [
        { commodityId: 800000206, rate: 40, maxStock: 500 },
        { commodityId: 800000219, rate: 50, maxStock: 20_000 },
      ],
      3,
    );
    const regrowing = new Date('2026-11-01T00:00:00Z');
    await stock(field.locationId, 800000146, 7_000, 10_000);
    await stock(field.locationId, 800000206, 800, 10_000, regrowing);
    await stock(field.locationId, 800000219, 4_000, 10_000, regrowing);

    await run('up');

    expect(await rows(field.locationId)).toEqual([
      // The first commodity is no longer configured for this type.
      { commodityId: 800000146, actualAmount: 7_000, maxAmount: 10_000, depletedAt: null },
      // Capped to the new max, so it counts as regrown.
      { commodityId: 800000206, actualAmount: 500, maxAmount: 500, depletedAt: null },
      // A higher max never raises the running stock.
      { commodityId: 800000219, actualAmount: 4_000, maxAmount: 20_000, depletedAt: 'set' },
    ]);
  });
});
