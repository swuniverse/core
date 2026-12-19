import { BadRequestException, HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { SpacecraftTractorService } from './spacecraft-tractor.service';

/** sc-WP-TRACT-1d: the row lock must work with the joined relations on PostgreSQL. */
describe('tractor beam activation (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  async function setup(targetShields: boolean, threatReactions: unknown[] = []) {
    const owner = await createUser(source);
    const stranger = await createUser(source);
    const shipClass = await source.getRepository('ShipClassDef').save({
      key: 'TRACTOR_ESCORT',
      name: 'Eskorte',
      category: 'SHIP',
      role: 'ESCORT',
    });
    const layer = await source
      .getRepository('Layer')
      .save({ name: 'Tractor', width: 10, height: 10 });
    const fieldType = await source
      .getRepository('GalaxyFieldType')
      .findOneByOrFail({});
    const field = await source
      .getRepository('GalaxyField')
      .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const location = await source
      .getRepository('SpaceLocation')
      .findOneByOrFail({ galaxyFieldId: field.id });
    const ship = async (name: string, shields: boolean, userId = owner.id) => {
      const saved = await source.getRepository('Spacecraft').save({
        name,
        userId,
        shipClassId: shipClass.id,
        locationId: location.id,
        energy: 20,
        runtimeSystems: { SHIELDS: { active: shields, cooldown: 0, integrity: 100 } },
      });
      // Without a shield module the runtime state drops SHIELDS (STU: systems need modules).
      await source.getRepository('SpacecraftModule').save({
        spacecraftId: saved.id,
        moduleType: 'Standard-Deflektorschild',
        category: 'SHIELDS',
        level: 1,
        integrity: 100,
        cooldown: 0,
        isActive: true,
      });
      return saved;
    };
    const puller = await ship('Hammer 1', false);
    const target = await ship('Hammer 2', targetShields);
    const foreign = await ship('Fremder', false, stranger.id);
    const messaging = { sendSystem: jest.fn(async () => undefined), sendFromPlayer: jest.fn(async () => undefined) };
    const service = new SpacecraftTractorService(
      source,
      new SpacecraftRuntimeStateService(),
      messaging as never,
      { destroyFromCombatInManager: jest.fn(async () => ({ lines: [], afterCommit: async () => undefined })) } as never,
      threatReactions as never,
    );
    return { owner, puller, target, foreign, service };
  }

  /** What the destruction pipeline persists for a held ship (STU `ClearTractoringBeam`). */
  const destroyHeld = (heldId: number, pullerId: number) =>
    source.transaction(async (manager) => {
      await manager.update('Spacecraft', heldId, { status: 'DESTROYED', hull: 0 });
      await manager.update('Spacecraft', pullerId, { tractoredShipId: null });
    });

  it('refuses cleanly when the foreign target is destroyed during the threat reaction', async () => {
    let foreignId = 0;
    const reaction = {
      reactToThreat: jest.fn(async () => {
        await source.getRepository('Spacecraft').update(foreignId, { status: 'DESTROYED', hull: 0 });
        return null;
      }),
    };
    const { owner, puller, foreign, service } = await setup(false, [reaction]);
    foreignId = foreign.id;

    await expect(service.activate(puller.id, owner.id, foreign.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: puller.id })).toMatchObject({
      tractoredShipId: null,
    });
  });

  it('refuses a destroyed foreign target without a server error', async () => {
    const { owner, puller, foreign, service } = await setup(false);
    await source.getRepository('Spacecraft').update(foreign.id, { status: 'DESTROYED', hull: 0 });

    await expect(service.activate(puller.id, owner.id, foreign.id)).rejects.toBeInstanceOf(HttpException);
  });

  it('releases the beam without a server error while the foreign target is destroyed at the same time', async () => {
    const { owner, puller, foreign, service } = await setup(false);
    await service.activate(puller.id, owner.id, foreign.id);

    const results = await Promise.allSettled([
      service.deactivate(puller.id, owner.id),
      destroyHeld(foreign.id, puller.id),
    ]);

    for (const result of results) {
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(HttpException);
    }
    expect(await source.getRepository('Spacecraft').findOneByOrFail({ id: puller.id })).toMatchObject({
      tractoredShipId: null,
    });
  });

  it('locks both ships and captures the target', async () => {
    const { owner, puller, target, service } = await setup(false);

    await expect(service.activate(puller.id, owner.id, target.id)).resolves.toMatchObject({
      message: 'Der Traktorstrahl wurde auf die Hammer 2 gerichtet',
    });
    const saved = await source.getRepository('Spacecraft').findOneByOrFail({ id: puller.id });
    expect(saved.tractoredShipId).toBe(target.id);
    expect(saved.energy).toBe(18);
  });

  it('lets the held ship attempt an escape without a lock error', async () => {
    const { owner, puller, target, service } = await setup(false);
    await service.activate(puller.id, owner.id, target.id);

    await expect(service.escape(target.id, owner.id, () => 100)).resolves.toBeDefined();
  });

  it('reports the STU reason instead of a server error when the source is shielded', async () => {
    const { owner, puller, target, service } = await setup(true);

    await expect(service.activate(target.id, owner.id, puller.id)).rejects.toThrow(
      'Hammer 2: System Traktorstrahl konnte nicht aktiviert werden, weil die Schilde aktiviert sind',
    );
  });
});
