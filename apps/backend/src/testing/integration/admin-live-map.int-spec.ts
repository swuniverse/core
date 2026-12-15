import { DataSource } from 'typeorm';
import { AdminLiveMapService } from '../../modules/starmap/admin-live-map.service';
import type { AnomalyRegistry } from '../../modules/anomaly/anomaly-registry';
import { FlightSignatureService } from '../../modules/spacecraft/flight-signature.service';
import { SpaceLocationKind } from '../../modules/starmap/entities/space-location.entity';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from './database';

describe('Admin live map (PostgreSQL)', () => {
  let source: DataSource;
  let service: AdminLiveMapService;
  const now = new Date('2026-11-16T12:00:00Z');
  const registry = {
    find: (key: string) => (key === 'ION_STORM' ? { name: 'Ionensturm' } : undefined),
  } as unknown as AnomalyRegistry;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    service = new AdminLiveMapService(source, registry);
  });
  beforeEach(async () => resetDatabase(source, { withoutShipClasses: true }));
  afterAll(async () => source?.destroy());

  async function setup() {
    const user = await createUser(source);
    const other = await createUser(source);
    const alliance = await source.getRepository('Alliance').save({
      name: 'Test',
      factionId: (await source.getRepository('FactionEntity').findOneByOrFail({})).id,
    });
    await source
      .getRepository('AllianceMembership')
      .save({ allianceId: alliance.id, userId: user.id });
    const layer = await source
      .getRepository('Layer')
      .save({ name: 'Trails', width: 5, height: 5 });
    const second = await source
      .getRepository('Layer')
      .save({ name: 'Other', width: 5, height: 5 });
    const type = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const at = async (layerId: number, cx: number, cy: number) => {
      const field = await source
        .getRepository('GalaxyField')
        .save({ layerId, cx, cy, fieldTypeId: type.id });
      const location = await source
        .getRepository('SpaceLocation')
        .findOneByOrFail({ galaxyFieldId: field.id });
      return { field, location };
    };
    const origin = await at(layer.id, 1, 1);
    const destination = await at(layer.id, 2, 1);
    const foreignLayer = await at(second.id, 1, 1);
    const system = await source.getRepository('StarSystem').save({
      name: 'Tatoo',
      cx: 4,
      cy: 3,
      layerId: layer.id,
      systemTypeId: 1,
      maxX: 5,
      maxY: 5,
    });
    const systemField = await source
      .getRepository('SystemField')
      .save({ starSystemId: system.id, sx: 2, sy: 2, fieldTypeId: type.id });
    const locations = source.getRepository('SpaceLocation');
    const inSystem =
      (await locations.findOneBy({ systemFieldId: systemField.id })) ??
      (await locations.save({ kind: SpaceLocationKind.SYSTEM_FIELD, systemFieldId: systemField.id }));
    const add = async (
      locationId: number,
      spacecraftId: number,
      userId: number,
      fromDirection: string | null,
      toDirection: string | null,
      ageHours = 1,
      isCloaked = false,
    ) => {
      const signature = await source.getRepository('FlightSignature').save({
        locationId,
        spacecraftId,
        userId,
        fromDirection,
        toDirection,
        shipClassId: 1,
        shipClassName: 'Test',
        spacecraftName: 'Test',
        isCloaked,
      });
      // Written like the DB default does: in the session zone, independent of the Node zone.
      await source.query(
        'UPDATE flight_signatures SET "createdAt" = to_timestamp($2 / 1000.0) WHERE id = $1',
        [signature.id, now.getTime() - ageHours * 3600000],
      );
      return signature;
    };
    await add(origin.location.id, 101, user.id, null, 'EAST');
    await add(origin.location.id, 101, user.id, 'WEST', 'EAST');
    await add(origin.location.id, 102, other.id, 'NORTH', 'EAST', 20, true);
    await add(destination.location.id, 101, user.id, 'WEST', null);
    await add(origin.location.id, 103, user.id, null, 'SOUTH', 49);
    await add(origin.location.id, 104, user.id, null, 'SOUTH', -1);
    await add(foreignLayer.location.id, 106, user.id, null, 'SOUTH');
    return { user, other, alliance, layer, second, origin, destination, foreignLayer, inSystem };
  }

  async function ship(
    userId: number,
    locationId: number,
    extra: Record<string, unknown> = {},
  ) {
    const shipClass = await source.getRepository('ShipClassDef').save({
      key: `LIVE_${Math.random()}`,
      name: 'Jäger',
      category: 'SHIP',
      role: 'FIGHTER',
    });
    return source.getRepository('Spacecraft').save({
      userId,
      name: 'Kontakt',
      shipClassId: shipClass.id,
      locationId,
      ...extra,
    });
  }

  it('lists every spacecraft of the layer, marking cloaked and RPG-hidden ones', async () => {
    const { user, other, alliance, layer, origin, foreignLayer, inSystem } = await setup();
    const cloaked = await ship(user.id, origin.location.id, {
      name: 'Getarnt',
      runtimeSystems: { CLOAK: { active: true } },
    });
    const hidden = await ship(other.id, inSystem.id, { name: 'Szene' });
    const plot = await source.getRepository('RpgPlot').save({ creatorId: other.id, title: 'Szene des Tages' });
    await source.query('UPDATE spacecraft SET "rpgPlotId" = $2, "rpgHidden" = true WHERE id = $1', [
      hidden.id,
      plot.id,
    ]);
    await ship(other.id, origin.location.id, { status: 'DESTROYED' });
    await ship(other.id, foreignLayer.location.id);

    const map = await service.getLiveMap(layer.id, {}, now);
    expect(map.layer).toEqual({ id: layer.id, name: 'Trails', width: 5, height: 5 });
    expect(map.spacecraft).toEqual([
      expect.objectContaining({
        id: cloaked.id,
        name: 'Getarnt',
        className: 'Jäger',
        shipClassId: cloaked.shipClassId,
        shipClassKey: expect.stringMatching(/^LIVE_/),
        cx: 1,
        cy: 1,
        inSystem: false,
        cloaked: true,
        rpgHidden: false,
        userId: user.id,
        userName: user.username,
        allianceId: alliance.id,
        allianceName: 'Test',
      }),
      expect.objectContaining({
        id: hidden.id,
        cx: 4,
        cy: 3,
        inSystem: true,
        systemName: 'Tatoo',
        cloaked: false,
        rpgHidden: true,
        allianceId: null,
      }),
    ]);
  });

  it('returns traces newest first within age and limit, plus the selected ship', async () => {
    const { layer, user, other } = await setup();
    const all = await service.getLiveMap(layer.id, {}, now);
    // The 49 h, future and foreign-layer traces never appear.
    expect(all.flightSignatures.map((s) => [s.spacecraftId, s.time])).toEqual([
      [101, now.getTime() - 3600000],
      [101, now.getTime() - 3600000],
      [101, now.getTime() - 3600000],
      [102, now.getTime() - 20 * 3600000],
    ]);
    expect(all.flightSignatures[3]).toEqual(
      expect.objectContaining({
        cloaked: true,
        shipClassId: 1,
        shipClassKey: null,
        fromDirection: 'NORTH',
        toDirection: 'EAST',
        userId: other.id,
        cx: 1,
        cy: 1,
      }),
    );
    expect(all.maxSignatureAge).toBe(172800);

    const young = await service.getLiveMap(layer.id, { maxSignatureAge: 2 * 3600 }, now);
    expect(young.flightSignatures.every((s) => s.userId === user.id)).toBe(true);
    expect(young.flightSignatures).toHaveLength(3);

    const limited = await service.getLiveMap(layer.id, { signatureLimit: 1, shipId: 102 }, now);
    expect(limited.flightSignatures).toHaveLength(1);
    expect(limited.selectedShipSignatures.map((s) => s.spacecraftId)).toEqual([102]);
  });

  it('reports active anomalies with ion storm movement and the weather per layer', async () => {
    const { layer, second, origin, destination, foreignLayer } = await setup();
    const storm = await source.getRepository('AnomalyType').save({ key: 'ION_STORM' });
    const ellipse = await source.getRepository('AnomalyType').save({ key: 'SUBSPACE_ELLIPSE' });
    const anomalies = source.getRepository('Anomaly');
    const root = await anomalies.save({
      typeId: storm.id,
      locationId: null,
      remainingTicks: 1000,
      data: { layerId: layer.id, directionInDegrees: -90, velocity: 3, movementType: 'VARIABLE' },
    });
    const field = await anomalies.save({
      typeId: storm.id,
      locationId: origin.location.id,
      parentId: root.id,
      remainingTicks: 10,
    });
    await anomalies.save({ typeId: storm.id, locationId: destination.location.id, parentId: root.id, remainingTicks: 0 });
    await anomalies.save({ typeId: ellipse.id, locationId: destination.location.id, remainingTicks: 5 });
    await anomalies.save({ typeId: storm.id, locationId: foreignLayer.location.id, remainingTicks: 5 });

    const map = await service.getLiveMap(layer.id, {}, now);
    expect(map.anomalies).toEqual([
      {
        id: field.id,
        type: 'ION_STORM',
        typeName: 'Ionensturm',
        cx: 1,
        cy: 1,
        remainingTicks: 10,
        rootId: root.id,
        movement: { directionInDegrees: 270, velocity: 3, movementType: 'VARIABLE' },
      },
      expect.objectContaining({ type: 'SUBSPACE_ELLIPSE', typeName: 'SUBSPACE_ELLIPSE', cx: 2, cy: 1 }),
    ]);

    expect(await service.getWeather()).toEqual([
      expect.objectContaining({ layerId: layer.id, stormFields: [{ cx: 1, cy: 1 }] }),
      expect.objectContaining({ layerId: second.id, stormFields: [{ cx: 1, cy: 1 }] }),
    ]);
  });

  it('rejects nonexistent layers', async () => {
    await expect(service.getLiveMap(999, {}, now)).rejects.toThrow('Ebene nicht gefunden');
  });

  it('counts colony-list signatures in one query exactly like the sector scan (col-AUD-02a)', async () => {
    const { user, other, origin, destination } = await setup();
    const signatures = new FlightSignatureService(
      source.getRepository('FlightSignature') as never,
      {} as never,
    );
    const locations = [origin.location.id, destination.location.id];
    for (const viewer of [user, other]) {
      const counts = await signatures.countVisibleAt(locations, viewer.id, now);
      for (const locationId of locations) {
        const scan = await signatures.getVisibleAt(locationId, viewer.id, now, true);
        expect(counts.get(locationId) ?? 0).toBe(
          scan.signatures.length + scan.fadedSignatures.uncloaked + scan.fadedSignatures.cloaked,
        );
      }
    }
    // Viewer `other` sees ship 101 on both fields; the 49 h and future rows never count.
    expect(await signatures.countVisibleAt(locations, other.id, now)).toEqual(
      new Map([[origin.location.id, 1], [destination.location.id, 1]]),
    );
  });
});
