import { createHash } from 'node:crypto';
import type { DataSource, QueryRunner } from 'typeorm';
import { NoSpecialSlotOnFighters1800777600000 } from '../../database/migrations/20270124090000-no-special-slot-on-fighters';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

type Selection = { slotId: string; commodityId: number };
const SLOT = 'fighter-cargo-1';
const HULL: Selection = { slotId: 'fighter-hull-1', commodityId: 5 };
const signature = (shipClassId: number, selections: Selection[]) =>
  createHash('sha256')
    .update(JSON.stringify({ shipClassId, moduleSelections: [...selections].sort((a, b) => a.slotId.localeCompare(b.slotId)) }))
    .digest('hex');

describe('fighters and shuttles without a special slot (PostgreSQL)', () => {
  const migration = new NoSpecialSlotOnFighters1800777600000();
  let source: DataSource;
  let runner: QueryRunner;
  let userId: number;
  let special: { id: number; type: string };

  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  afterAll(async () => source?.destroy());
  beforeEach(async () => {
    await resetDatabase(source, { withoutShipClasses: true });
    runner = source.createQueryRunner();
    userId = (await createUser(source)).id;
    [special] = await source.query(
      `SELECT i."outputCommodityId" AS id, i."moduleType" AS type FROM fabrication_items i
         JOIN fabrication_outputs o USING ("outputCommodityId") WHERE o."shipyardType" = 'SPECIAL' ORDER BY 1 LIMIT 1`);
  });
  afterEach(async () => runner.release());

  const shipClass = (key: string) =>
    source.getRepository('ShipClassDef').save({ key, name: key, category: 'FIGHTER', role: 'PULSE' });
  const plan = (shipClassId: number, name: string, selections: Selection[]) =>
    source.getRepository('ColonyShipBuildplan').save({
      userId, shipClassId, name, signature: signature(shipClassId, selections), moduleSelections: selections,
      moduleTypes: selections.map((selection) => (selection === HULL ? 'Rumpf' : special.type)),
      moduleCommodityIds: selections.map((selection) => selection.commodityId),
    });
  const plans = () => source.query(
    'SELECT id, name, "moduleSelections", "moduleTypes", "moduleCommodityIds", signature FROM colony_ship_buildplans ORDER BY id');

  it('drops the special module from saved and admin plans of fighters, and only there', async () => {
    const yWing = await shipClass('REBEL_FIGHTER_Y_WING');
    const other = await shipClass('OTHER_HULL');
    const withSpecial = [HULL, { slotId: SLOT, commodityId: special.id }];
    await plan(yWing.id, 'Y', withSpecial);
    const untouched = await plan(other.id, 'Anderer', withSpecial);
    await source.getRepository('AdminShipBuildplan').save({ name: 'Admin Y', shipClassId: yWing.id, moduleSelections: withSpecial });

    await migration.up(runner);

    expect(await plans()).toEqual([
      expect.objectContaining({ name: 'Y', moduleSelections: [HULL], moduleTypes: ['Rumpf'], moduleCommodityIds: [5], signature: signature(yWing.id, [HULL]) }),
      expect.objectContaining({ name: 'Anderer', moduleSelections: withSpecial, signature: untouched.signature }),
    ]);
    expect(await source.query(`SELECT "moduleSelections" FROM admin_ship_buildplans WHERE name = 'Admin Y'`)).toEqual([{ moduleSelections: [HULL] }]);
  });

  it('merges a plan that only differed in the special module', async () => {
    const yWing = await shipClass('REBEL_FIGHTER_Y_WING');
    const plain = await plan(yWing.id, 'Ohne', [HULL]);
    await plan(yWing.id, 'Mit', [HULL, { slotId: SLOT, commodityId: special.id }]);

    await migration.up(runner);

    expect((await plans()).map((row: { id: number }) => row.id)).toEqual([plain.id]);
  });
});
