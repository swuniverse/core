import { DataSource } from 'typeorm';
import type { AnomalyRandom } from '../anomaly/stu-random';
import { MessagingService } from '../messaging/messaging.service';
import { SpacecraftIonStormEffects } from './ion-storm-effects';
import { buildStarTileLayers } from '@swuniverse/shared';
import { layersInView, SunCoronaConsequence } from './sun-corona-consequence';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';

const NOW = 1_800_000_000_000;

describe('layersInView', () => {
  // Blue dwarf 4×4 centred on 10|10 covers 8–11 × 8–11.
  const layers = buildStarTileLayers({ system: { systemTypeId: 1057, maxX: 20, maxY: 20 }, celestialObjects: [{ id: 1, classId: 9001, posX: 10, posY: 10 }] });
  it('shows a sun as soon as one field of its tile area is visible, without any STAR_CORE field', () => {
    expect(layersInView(layers, [{ sx: 11, sy: 8 }])).toEqual(layers);
  });
  it('hides a sun when no visible field touches its tile area', () => {
    expect(layersInView(layers, [{ sx: 12, sy: 8 }, { sx: 7, sy: 10 }])).toEqual([]);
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
    // Blue dwarf 4×4 centred on 5|5: corona ring 3–6, core 4–5 × 4–5; no STAR_CORE fields, like live systems.
    const system = await source.getRepository('StarSystem').save({ name: 'Tatoo', cx: 1, cy: 1, layerId: layer.id, systemTypeId: 1057, maxX: 10, maxY: 10 });
    await source.getRepository('CelestialObject').save({ systemId: system.id, objectType: 0, classId: 9001, posX: 5, posY: 5 });
    const empty = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = async (sx: number, sy: number) => {
      const saved = await source.getRepository('SystemField').save({ starSystemId: system.id, sx, sy, fieldTypeId: empty.id });
      return source.getRepository('SystemField').findOneOrFail({ where: { id: saved.id }, relations: { fieldType: true } });
    };
    const core = await field(5, 5);
    const corona = await field(6, 5);
    const outside = await field(7, 5);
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

  it('leaves ships next to the sun alone', async () => {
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

  it('damages but does not destroy a ship already standing in the core on the tick', async () => {
    const { consequence, core, ship, destruction } = await setup();
    const alt = await ship('Alt', core.id);

    await consequence.onTick(alt as never, core as never);

    expect(destruction.destroyInManager).not.toHaveBeenCalled();
    expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: alt.id })).toMatchObject({ hull: 80 });
  });
});
