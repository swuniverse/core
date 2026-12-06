import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { RpgPlot } from '../../modules/rpg/rpg-plot.entity';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../../modules/spacecraft/entities/spacecraft.entity';
import { GalaxyField } from '../../modules/starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../../modules/starmap/entities/galaxy-field-type.entity';
import { Layer } from '../../modules/starmap/entities/layer.entity';
import { SpaceLocation } from '../../modules/starmap/entities/space-location.entity';
import { RpgDisabledSpacecraft1796551200000 } from '../migrations/20261206100000-rpg-disabled-spacecraft';

/** STU `RPGShipSystem::deactivate`: removing the RPG transponder ends the disabled state. */
describe('RPG disabled spacecraft migration (PostgreSQL)', () => {
  let source: DataSource;
  const migration = new RpgDisabledSpacecraft1796551200000();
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
    await source?.destroy();
  });

  async function disabledRpgShip() {
    const owner = await createUser(source, { username: 'spielleiter' });
    const other = await createUser(source, { username: 'anderer' });
    const layer = await source.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const fieldTypeId = (await source.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await source.getRepository(GalaxyField).save({ layerId: layer.id, cx: 2, cy: 3, fieldTypeId });
    const locationId = (await source.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
    const shipClassId = (
      await source.getRepository(ShipClassDef).save({ key: 'TEST_FRIGATE', name: 'Fregatte', category: 'FRIGATE', role: 'ESCORT' })
    ).id;
    const plot = await source.getRepository(RpgPlot).save({ creatorId: owner.id, title: 'Szene des Tages' });
    const ship = await source.getRepository(Spacecraft).save({
      name: 'Szene', userId: owner.id, shipClassId, locationId, runtimeSystems: {}, hullMax: 100, disabled: true,
    } as Partial<Spacecraft> as Spacecraft);
    await source.query('UPDATE spacecraft SET "rpgPlotId" = $2 WHERE id = $1', [ship.id, plot.id]);
    return { ship, other, plot };
  }
  const disabled = async (id: number) =>
    (await source.query('SELECT disabled FROM spacecraft WHERE id = $1', [id]))[0].disabled as boolean;

  it('keeps the state with the transponder and clears it when the transponder is removed', async () => {
    const { ship } = await disabledRpgShip();
    await source.query('UPDATE spacecraft SET name = $2 WHERE id = $1', [ship.id, 'Umbenannt']);
    expect(await disabled(ship.id)).toBe(true);

    await source.query('UPDATE spacecraft SET "rpgPlotId" = NULL WHERE id = $1', [ship.id]);
    expect(await disabled(ship.id)).toBe(false);
    // A stale entity save cannot disable a ship without transponder.
    await source.query('UPDATE spacecraft SET disabled = true WHERE id = $1', [ship.id]);
    expect(await disabled(ship.id)).toBe(false);
  });

  it('clears the state when the ship changes hands or the plot is deleted', async () => {
    const first = await disabledRpgShip();
    await source.query('UPDATE spacecraft SET "userId" = $2 WHERE id = $1', [first.ship.id, first.other.id]);
    expect(await disabled(first.ship.id)).toBe(false);

    await resetDatabase(source);
    const second = await disabledRpgShip();
    await source.getRepository(RpgPlot).delete(second.plot.id);
    expect(await disabled(second.ship.id)).toBe(false);
  });

  it('rolls back to the previous trigger and column set', async () => {
    await run('down');
    try {
      expect(
        await source.query(
          `SELECT 1 FROM information_schema.columns WHERE table_name = 'spacecraft' AND column_name = 'disabled'`,
        ),
      ).toEqual([]);
    } finally {
      await run('up');
    }
    const { ship } = await disabledRpgShip();
    await source.query('UPDATE spacecraft SET "rpgPlotId" = NULL WHERE id = $1', [ship.id]);
    expect(await disabled(ship.id)).toBe(false);
  });
});
