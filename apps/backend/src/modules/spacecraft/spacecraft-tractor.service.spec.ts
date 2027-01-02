import { MessageTargetKind } from '@swuniverse/shared';
jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftStatus: { IDLE: 'IDLE', IN_FLIGHT: 'IN_FLIGHT', DESTROYED: 'DESTROYED' },
  SpacecraftKind: { SHIP: 'SHIP', STATION: 'STATION' },
}));

import { SpacecraftTractorService } from './spacecraft-tractor.service';

function setup() {
  const source = {
    id: 1,
    userId: 7,
    name: 'Falcon',
    locationId: 9,
    location: { kind: 'GALAXY_FIELD', galaxyField: { cx: 2, cy: 3 } },
    status: 'IDLE',
    energy: 10,
    tractoredShipId: null as number | null,
    tractoredShip: null as unknown,
    modules: [{ category: 'TRACTOR_BEAM', moduleType: 'Standard-Traktorstrahl', integrity: 100, isActive: true }],
    runtimeSystems: {
      TRACTOR_BEAM: { active: false, cooldown: 0, integrity: 100 },
      SHIELDS: { active: false, cooldown: 0, integrity: 100 },
      WARPDRIVE: { active: false, cooldown: 0, integrity: 100 },
    },
  };
  const target = {
    id: 2,
    userId: 7,
    name: 'Ghost',
    locationId: 9,
    location: { kind: 'GALAXY_FIELD', galaxyField: { cx: 2, cy: 3 } },
    status: 'IDLE',
    energy: 50,
    hull: 100,
    hullMax: 100,
    tractoredShipId: null as number | null,
    modules: [],
    runtimeSystems: {
      SHIELDS: { active: false, cooldown: 0, integrity: 100 },
    },
    user: {
      id: 7,
      isNpc: false,
      vacationMode: false,
      vacationStartedAt: null as Date | null,
    },
  };
  const ships = [source, target];
  const manager = {
    findOne: jest.fn(async (_entity, options) =>
      ships.find((ship) =>
        options.where.id != null
          ? ship.id === options.where.id
          : ship.tractoredShipId === options.where.tractoredShipId,
      ) ?? null,
    ),
    findOneBy: jest.fn(async (_entity, where) =>
      ships.find((ship) => ship.tractoredShipId === where.tractoredShipId) ?? null,
    ),
    save: jest.fn(async (value) => value),
  };
  const dataSource = { transaction: jest.fn(async (work) => work(manager)), manager };
  const runtime = { initialize: jest.fn((ship) => ship.runtimeSystems) };
  const messaging = {
    sendSystem: jest.fn(async () => undefined),
    sendFromPlayer: jest.fn(async () => undefined),
  };
  const reaction = { reactToThreat: jest.fn(async (): Promise<unknown> => null) };
  const destroyed = { afterCommit: jest.fn(async () => undefined) };
  const destruction = {
    destroyFromCombatInManager: jest.fn(async () => ({ lines: [] as string[], afterCommit: destroyed.afterCommit })),
  };
  const transitions = { reactInPlace: jest.fn(async () => []) };
  const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
  return {
    service: new SpacecraftTractorService(
      dataSource as any,
      runtime as any,
      messaging as any,
      destruction as any,
      [reaction as any],
      transitions as any,
      crewEnhancement as any,
    ),
    crewEnhancement,
    transitions,
    messaging,
    destruction,
    destroyed,
    dataSource,
    reaction,
    ships,
    source,
    target,
    manager,
  };
}

describe('SpacecraftTractorService', () => {
  it.each(['FRIEND', 'NEUTRAL', 'ENEMY'])('captures a foreign %s ship regardless of stance', async () => {
    const { service, source, target } = setup();
    target.userId = 8;
    target.user.id = 8;

    await service.activate(source.id, source.userId, target.id);

    expect(source.tractoredShipId).toBe(target.id);
  });

  it('rejects a shielded foreign target', async () => {
    const { service, source, target } = setup();
    target.userId = 8;
    target.user.id = 8;
    target.runtimeSystems.SHIELDS.active = true;

    await expect(service.activate(source.id, source.userId, target.id)).rejects.toThrow(
      'Die Ghost kann aufgrund der aktiven Schilde nicht erfasst werden',
    );
  });

  it.each([
    ['shields', (s: ReturnType<typeof setup>) => { s.source.runtimeSystems.SHIELDS.active = true; }, 'die Schilde aktiviert sind'],
    ['cloak', (s: ReturnType<typeof setup>) => { (s.source.runtimeSystems as Record<string, unknown>).CLOAK = { active: true, cooldown: 0, integrity: 100 }; }, 'die Tarnung aktiviert ist'],
    ['docked', (s: ReturnType<typeof setup>) => { (s.source as Record<string, unknown>).dockedAtId = 5; }, 'das Schiff angedockt ist'],
  ])('reports STU activation failure when the source has %s', async (_name, arrange, reason) => {
    const ctx = setup();
    arrange(ctx);

    await expect(ctx.service.activate(ctx.source.id, ctx.source.userId, ctx.target.id)).rejects.toThrow(
      `Falcon: System Traktorstrahl konnte nicht aktiviert werden, weil ${reason}`,
    );
    expect(ctx.source.tractoredShipId).toBeNull();
  });

  it('reports STU activation failure when the source is held itself', async () => {
    const { service, source, target, ships } = setup();
    ships.push({ ...target, id: 3, name: 'Hunter', tractoredShipId: source.id } as never);

    await expect(service.activate(source.id, source.userId, target.id)).rejects.toThrow(
      'Falcon: System Traktorstrahl konnte nicht aktiviert werden, weil das Schiff selbst von dem Traktorstrahl der Hunter erfasst ist',
    );
  });

  it('rejects a target whose owner has effective vacation protection', async () => {
    const { service, source, target } = setup();
    target.userId = 8;
    target.user.id = 8;
    target.user.vacationMode = true;
    target.user.vacationStartedAt = new Date(Date.now() - 49 * 60 * 60 * 1000);

    await expect(service.activate(source.id, source.userId, target.id)).rejects.toThrow(
      'Der Spieler befindet sich im Urlaubsmodus',
    );
  });

  it('captures an NPC target like STU', async () => {
    const { service, source, target } = setup();
    target.userId = 8;
    target.user.id = 8;
    target.user.isNpc = true;

    await service.activate(source.id, source.userId, target.id);

    expect(source.tractoredShipId).toBe(target.id);
  });

  describe('threat reaction (STU ThreatReaction)', () => {
    const report = { rounds: [{ round: 1, lines: [{ text: 'Ghost feuert' }] }] };

    it('lets the target react before the beam locks and returns its report', async () => {
      const { service, source, target, reaction } = setup();
      target.userId = 8;
      reaction.reactToThreat.mockImplementation(async () => {
        expect(source.tractoredShipId).toBeNull();
        return report;
      });

      const result = await service.activate(source.id, source.userId, target.id);

      expect(reaction.reactToThreat).toHaveBeenCalledWith(source.id, target.id, 'ACTIVATE_TRACTOR');
      expect(result).toEqual({ message: 'Der Traktorstrahl wurde auf die Ghost gerichtet', threatReport: report });
      expect(source.tractoredShipId).toBe(target.id);
    });

    it('does not react when the request is invalid', async () => {
      const { service, source, target, reaction } = setup();
      source.energy = 0;

      await expect(service.activate(source.id, source.userId, target.id)).rejects.toThrow();
      expect(reaction.reactToThreat).not.toHaveBeenCalled();
    });

    it('checks target shields only after the reaction', async () => {
      const { service, source, target, reaction } = setup();
      target.userId = 8;
      target.runtimeSystems.SHIELDS.active = true;
      reaction.reactToThreat.mockResolvedValue(report);

      const result = await service.activate(source.id, source.userId, target.id);

      expect(reaction.reactToThreat).toHaveBeenCalled();
      expect(result).toEqual({
        message: 'Die Ghost kann aufgrund der aktiven Schilde nicht erfasst werden',
        threatReport: report,
      });
      expect(source.tractoredShipId).toBeNull();
    });

    it('aborts with the report when the causing ship was destroyed', async () => {
      const { service, source, target, reaction, ships } = setup();
      target.userId = 8;
      reaction.reactToThreat.mockImplementation(async () => {
        ships.splice(ships.indexOf(source), 1);
        return report;
      });

      const result = await service.activate(source.id, source.userId, target.id);

      expect(result).toEqual({ message: 'Das Schiff wurde bei dem Angriff zerstört', threatReport: report });
      expect(source.tractoredShipId).toBeNull();
    });

    it('aborts when the tractor beam was destroyed in the reaction', async () => {
      const { service, source, target, reaction } = setup();
      target.userId = 8;
      reaction.reactToThreat.mockImplementation(async () => {
        source.runtimeSystems.TRACTOR_BEAM.integrity = 0;
        return report;
      });

      const result = await service.activate(source.id, source.userId, target.id);

      expect(result.message).toBe('Der Traktorstrahl wurde bei dem Angriff zerstört');
    });
  });

  it('rejects a station like STU, which only tractors ships', async () => {
    const { service, source, target } = setup();
    (target as { kind?: string }).kind = 'STATION';

    await expect(service.activate(source.id, source.userId, target.id)).rejects.toThrow(
      'Das Ziel kann nicht erfasst werden',
    );
  });

  it('notifies the foreign target owner in the name of the source owner with the sector (STU ActivateTractorBeam)', async () => {
    const { service, source, target, messaging } = setup();
    target.userId = 8;
    target.user.id = 8;

    await service.activate(source.id, source.userId, target.id);

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      7,
      8,
      'Die Ghost wurde in Sektor 2|3 vom Traktorstrahl der Falcon erfasst',
      'SHIP',
      { kind: MessageTargetKind.SPACECRAFT, id: 2 },
    );
    expect(messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('captures an own ship at the same field for 2 EPS', async () => {
    const { service, source, target, manager } = setup();

    await service.activate(source.id, source.userId, target.id);

    expect(source.energy).toBe(8);
    expect(source.tractoredShipId).toBe(target.id);
    expect(source.runtimeSystems.TRACTOR_BEAM.active).toBe(true);
    expect(manager.save).toHaveBeenCalledWith(source);
  });

  it('escapes on a successful STU roll for 20 EPS and destroys the beam', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;
    source.tractoredShip = target;
    source.runtimeSystems.TRACTOR_BEAM.active = true;

    const result = await service.escape(target.id, target.userId, () => 1);

    expect(result.outcome).toBe('ESCAPED');
    expect(target.energy).toBe(30);
    expect(source.tractoredShipId).toBeNull();
    expect(source.runtimeSystems.TRACTOR_BEAM).toMatchObject({ active: false, integrity: 0 });
    expect(source.modules[0]).toMatchObject({ integrity: 0, isActive: false });
  });

  it('trains the technical crew of the source when the beam locks (STU ACTIVATE_TRACTOR_BEAM)', async () => {
    const { service, source, target, manager, crewEnhancement } = setup();

    await service.activate(source.id, source.userId, target.id);

    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(source.id, 'ACTIVATE_TRACTOR_BEAM', manager);
  });

  it('trains the navigators of the escaping ship only when the escape succeeds (STU ESCAPE_TRACTOR_BEAM)', async () => {
    const escaped = setup();
    escaped.source.tractoredShipId = escaped.target.id;
    await escaped.service.escape(escaped.target.id, escaped.target.userId, () => 1);
    expect(escaped.crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(
      escaped.target.id,
      'ESCAPE_TRACTOR_BEAM',
      escaped.manager,
    );

    const failed = setup();
    failed.source.tractoredShipId = failed.target.id;
    await failed.service.escape(failed.target.id, failed.target.userId, () => 50);
    expect(failed.crewEnhancement.enhanceSpacecraft).not.toHaveBeenCalled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('runs the alert check after escaping a puller in hyperspace (%s) like STU', async (warped, checks) => {
    const { service, source, target, transitions } = setup();
    source.tractoredShipId = target.id;
    source.runtimeSystems.WARPDRIVE.active = warped;

    await service.escape(target.id, target.userId, () => 1);

    expect(transitions.reactInPlace).toHaveBeenCalledTimes(checks);
    if (checks) expect(transitions.reactInPlace).toHaveBeenCalledWith(target);
  });

  it('returns the alert fight after escaping a puller in hyperspace', async () => {
    const { service, source, target, transitions } = setup();
    source.tractoredShipId = target.id;
    source.runtimeSystems.WARPDRIVE.active = true;
    const report = { rounds: [] };
    transitions.reactInPlace.mockResolvedValueOnce([report] as never);

    const result = await service.escape(target.id, target.userId, () => 1);

    expect(result.combatReports).toEqual([report]);
  });

  it('returns the energy left after the alert fight of an escape', async () => {
    const { service, source, target, transitions } = setup();
    source.tractoredShipId = target.id;
    source.runtimeSystems.WARPDRIVE.active = true;
    transitions.reactInPlace.mockImplementationOnce(async () => {
      target.energy = 12;
      return [{ rounds: [] }] as never;
    });

    const result = await service.escape(target.id, target.userId, () => 1);

    expect(result.energy).toBe(12);
  });

  it('reports a successful escape like STU EscapeTractorBeam', async () => {
    const { service, source, target, messaging } = setup();
    target.userId = 8;
    source.tractoredShipId = target.id;
    source.tractoredShip = target;

    await service.escape(target.id, target.userId, () => 1);

    expect(messaging.sendFromPlayer.mock.calls).toEqual([
      [7, 8, 'Der auf die Ghost gerichtete Traktorstrahl wurde in Sektor 2|3 deaktiviert', 'SHIP'],
      [
        8,
        7,
        'Bei dem Fluchtversuch der Ghost wurde der Traktorstrahl der Falcon in Sektor 2|3 zerstört',
        'SHIP',
        { kind: MessageTargetKind.SPACECRAFT, id: 1 },
      ],
    ]);
    expect(messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('reports a failed escape in the name of the escaping owner', async () => {
    const { service, source, target, messaging } = setup();
    target.userId = 8;
    source.tractoredShipId = target.id;
    source.tractoredShip = target;

    const rolls = [40, 10];
    await service.escape(target.id, target.userId, () => rolls.shift()!);

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      8,
      7,
      'Der Fluchtversuch der Ghost ist gescheitert',
      'SHIP',
      { kind: MessageTargetKind.SPACECRAFT, id: 1 },
    );
  });

  it('damages shields after a failed STU roll below 55', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;
    source.tractoredShip = target;

    const rolls = [40, 10];
    const result = await service.escape(target.id, target.userId, () => rolls.shift()!);

    expect(result.outcome).toBe('SHIELD_DAMAGE');
    expect(target.runtimeSystems.SHIELDS.integrity).toBe(90);
  });

  it('damages hull by 10-25 percent after a high failed STU roll', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;
    source.tractoredShip = target;

    const rolls = [80, 20];
    const result = await service.escape(target.id, target.userId, () => rolls.shift()!);

    expect(result.outcome).toBe('HULL_DAMAGE');
    expect(target.hull).toBe(80);
  });

  it('destroys a ship whose escape attempt breaks its hull through the destruction pipeline', async () => {
    const { service, source, target, destruction, destroyed, dataSource, manager, messaging } = setup();
    source.tractoredShipId = target.id;
    source.tractoredShip = target;
    target.hull = 10;

    const rolls = [80, 20];
    const result = await service.escape(target.id, target.userId, () => rolls.shift()!);

    expect(result.outcome).toBe('HULL_DAMAGE');
    // Same transaction as the hull damage: no ship is left IDLE at hull 0.
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(destruction.destroyFromCombatInManager).toHaveBeenCalledWith(
      manager,
      target.id,
      { userId: source.userId, name: 'Falcon' },
      'ESCAPE_TRACTOR',
    );
    expect(destroyed.afterCommit).toHaveBeenCalled();
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      target.userId,
      source.userId,
      'Die Ghost wurde beim Fluchtversuch zerstört',
      'SHIP',
      undefined,
    );
  });

  it('cannot release a tow in hyperspace', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;
    source.runtimeSystems.WARPDRIVE.active = true;
    await expect(service.deactivate(source.id, source.userId)).rejects.toThrow('Hyperantrieb');
    expect(source.tractoredShipId).toBe(target.id);
  });

  it('releases the target without an EPS cost', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;
    source.tractoredShip = target;
    source.runtimeSystems.TRACTOR_BEAM.active = true;

    await service.deactivate(source.id, source.userId);

    expect(source.energy).toBe(10);
    expect(source.tractoredShipId).toBeNull();
    expect(source.runtimeSystems.TRACTOR_BEAM.active).toBe(false);
  });

  it('tells the held ship owner that the beam was deactivated (STU TractorBeamShipSystem)', async () => {
    const { service, source, target, messaging } = setup();
    target.userId = 8;
    source.tractoredShipId = target.id;

    await service.deactivate(source.id, source.userId);

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      7,
      8,
      'Der auf die Ghost gerichtete Traktorstrahl wurde in Sektor 2|3 deaktiviert',
      'SHIP',
    );
  });

  it('sends nothing when no ship was held', async () => {
    const { service, source, messaging } = setup();

    await service.deactivate(source.id, source.userId);

    expect(messaging.sendFromPlayer).not.toHaveBeenCalled();
  });

  it('does not let another player release the beam', async () => {
    const { service, source, target } = setup();
    source.tractoredShipId = target.id;

    await expect(service.deactivate(source.id, source.userId + 1)).rejects.toThrow('Schiff nicht gefunden');
    expect(source.tractoredShipId).toBe(target.id);
  });
});
