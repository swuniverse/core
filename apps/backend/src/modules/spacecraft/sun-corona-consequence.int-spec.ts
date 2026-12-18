import { DataSource } from 'typeorm';
import type { AnomalyRandom } from '../anomaly/stu-random';
import { MessagingService } from '../messaging/messaging.service';
import { SpacecraftIonStormEffects } from './ion-storm-effects';
import { isCoronaField, starsInView, SunCoronaConsequence } from './sun-corona-consequence';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';

const NOW = 1_800_000_000_000;

describe('isCoronaField', () => {
  const core = [{ sx: 5, sy: 5 }];
  it('marks the 8 neighbours of a core field, not the core itself or fields two away', () => {
    expect(isCoronaField({ sx: 6, sy: 5 }, core)).toBe(true);
    expect(isCoronaField({ sx: 4, sy: 4 }, core)).toBe(true);
    expect(isCoronaField({ sx: 7, sy: 5 }, core)).toBe(false);
    expect(isCoronaField({ sx: 5, sy: 5, fieldType: { key: 'STAR_CORE' } }, core)).toBe(false);
  });
});

describe('starsInView', () => {
  const star = { posX: 10, posY: 10 };
  const core = (sx: number, sy: number) => ({ sx, sy, fieldType: { key: 'STAR_CORE' } });
  it('shows a star as soon as one core field of its disc is visible, even with the centre out of range', () => {
    expect(starsInView([star], [core(14, 10)])).toEqual([star]);
  });
  it('hides a star when only empty space or core fields of another star are visible', () => {
    expect(starsInView([star], [{ sx: 11, sy: 10, fieldType: { key: 'EMPTY_SPACE' } }, core(20, 10)])).toEqual([]);
  });
});

describe('sun corona tick (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  async function setup() {
    const owner = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Sun', width: 10, height: 10 });
    const system = await source.getRepository('StarSystem').save({ name: 'Tatoo', cx: 1, cy: 1, layerId: layer.id, systemTypeId: 1 });
    const types = source.getRepository('GalaxyFieldType');
    const empty = await types.findOneByOrFail({});
    const star = (await types.findOneBy({ key: 'STAR_CORE' })) ?? (await types.save({ key: 'STAR_CORE', name: 'Sternkern', passable: false }));
    const field = (sx: number, sy: number, fieldTypeId: number) =>
      source.getRepository('SystemField').save({ starSystemId: system.id, sx, sy, fieldTypeId });
    await field(5, 5, star.id);
    const corona = await field(6, 5, empty.id);
    const outside = await field(8, 5, empty.id);
    const shipClass = await source.getRepository('ShipClassDef').save({ key: 'SUN_TEST', name: 'Test', category: 'SHIP', role: 'SHIP' });
    const ship = async (name: string, systemFieldId: number) => {
      const location = await source.getRepository('SpaceLocation').findOneByOrFail({ systemFieldId });
      return source.getRepository('Spacecraft').save({
        userId: owner.id, shipClassId: shipClass.id, name, locationId: location.id,
        hull: 100, hullMax: 100, shields: 0, warpdrive: 5, warpdriveMax: 50, reactorFuel: 48, reactorFuelMax: 50,
        runtimeSystems: { SHIELDS: { active: true, integrity: 100 } },
      });
    };
    const random: AnomalyRandom = { integer: () => 1, normal: () => 10, skewed: () => 0 };
    const messaging = new MessagingService(source.getRepository('Message') as never, source.getRepository('User') as never, {} as never, { emitToUser: () => undefined } as never, {} as never);
    const destruction = {
      destroyInManager: jest.fn(async (manager: DataSource['manager'], id: number) => {
        await manager.getRepository('Spacecraft').delete(id);
        return { evacuatedCrew: 0 };
      }),
    };
    const storm = new SpacecraftIonStormEffects({
      random, messaging, destruction: destruction as never,
      crewEnhancement: { enhanceSpacecraft: jest.fn() }, hasIonStormReduction: () => false, now: () => NOW,
    });
    const core = await source.getRepository('SystemField').findOneOrFail({ where: { starSystemId: system.id, sx: 5, sy: 5 }, relations: { fieldType: true } });
    return { consequence: new SunCoronaConsequence(source, storm, destruction as never), core, corona, outside, ship, destruction };
  }

  it('charges hyperdrive and reactor, drops shields and damages the hull every tick in the corona', async () => {
    const { consequence, corona, ship } = await setup();
    const falke = await ship('Falke', corona.id);

    await consequence.onTick(falke as never, corona as never);

    // charge capped at the maximum: reactor 48 → 50
    expect(falke).toMatchObject({ warpdrive: 15, reactorFuel: 50 });
    // ceil(10 × 100 × 200 / 10000) = 20 hull damage
    expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: falke.id })).toMatchObject({
      hull: 80,
    });
    const [message] = await source.getRepository('Message').find();
    expect(message.body).toContain('befindet sich in der Korona einer Sonne.');
    expect(message.body).toContain('Sonnenenergie: Hyperantrieb +10, Reaktor +2.');
  });

  it('leaves ships two fields from the core alone', async () => {
    const { consequence, outside, ship } = await setup();
    const fern = await ship('Fern', outside.id);

    await consequence.onTick(fern as never, outside as never);

    expect(fern).toMatchObject({ warpdrive: 5, reactorFuel: 48 });
    expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: fern.id })).toMatchObject({ hull: 100 });
    expect(await source.getRepository('Message').count()).toBe(0);
  });

  it('destroys a forgotten ship and names the corona as cause', async () => {
    const { consequence, corona, ship, destruction } = await setup();
    const wrack = await ship('Wrack', corona.id);
    await source.getRepository('Spacecraft').update(wrack.id, { hull: 5 });
    wrack.hull = 5;

    await consequence.onTick(wrack as never, corona as never);

    expect(destruction.destroyInManager).toHaveBeenCalledWith(expect.anything(), wrack.id, 'ANOMALY', undefined, undefined, 'Sonnenkorona');
    expect(wrack.status).toBe('DESTROYED');
  });

  it('destroys a ship flying into the star core, but not one entering the corona', async () => {
    const { consequence, core, corona, ship, destruction } = await setup();
    const ikarus = await ship('Ikarus', corona.id);
    const messages: string[] = [];

    await consequence.onEnterField(ikarus as never, corona as never, messages);
    expect(destruction.destroyInManager).not.toHaveBeenCalled();

    await consequence.onEnterField(ikarus as never, core as never, messages);
    expect(destruction.destroyInManager).toHaveBeenCalledWith(expect.anything(), ikarus.id, 'FIELD_DAMAGE', undefined, expect.stringContaining('Kern einer Sonne'));
    expect(ikarus.status).toBe('DESTROYED');
    expect(messages).toEqual([expect.stringContaining('verglüht')]);
  });
});
