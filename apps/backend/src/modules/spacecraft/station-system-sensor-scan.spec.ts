import { SpacecraftScanService } from './spacecraft-scan.service';

type Row = Record<string, any>;

const NOW = Date.now();

function queryBuilder(rows: Row[]) {
  const qb: Row = {};
  for (const method of ['leftJoin', 'innerJoin', 'addSelect', 'select', 'innerJoinAndSelect', 'where', 'andWhere']) {
    qb[method] = () => qb;
  }
  qb.getMany = async () => rows;
  qb.getRawMany = async () => [];
  return qb;
}

function setup(stationOverrides: Row = {}) {
  const station: Row = {
    id: 10,
    userId: 1,
    locationId: 1,
    kind: 'STATION',
    stationRole: 'SENSOR',
    status: 'IDLE',
    energy: 20,
    modules: [],
    location: { id: 1, kind: 'GALAXY_FIELD', galaxyField: { layerId: 2, cx: 5, cy: 5 } },
    runtimeSystems: { LONG_RANGE_SENSORS: { active: true, integrity: 100 } },
    ...stationOverrides,
  };
  const galaxyField = {
    id: 77,
    cx: 8,
    cy: 2,
    starSystem: { id: 4, name: 'Yavin', systemTypeId: 3, maxX: 6, maxY: 6 },
  };
  const fieldRow = {
    id: 501,
    sx: 2,
    sy: 3,
    effects: [],
    fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Leerer Raum', effects: [] },
    celestialObject: null,
  };
  const star = { posX: 3, posY: 3, classId: 9001 };
  const ships = [
    { id: 20, userId: 2, name: 'Sichtbar', shipClassId: 7, kind: 'SHIP', locationId: 9, rpgHidden: false, runtimeSystems: {}, user: { username: 'Fremd' }, location: { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 4, sx: 2, sy: 3 } } },
    { id: 21, userId: 2, name: 'Getarnt', shipClassId: 7, kind: 'SHIP', runtimeSystems: { CLOAK: { active: true } }, user: { username: 'Fremd' }, location: { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 4, sx: 4, sy: 4 } } },
    { id: 22, userId: 2, name: 'Szene', shipClassId: 7, kind: 'SHIP', rpgHidden: true, runtimeSystems: {}, user: { username: 'Fremd' }, location: { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 4, sx: 5, sy: 5 } } },
    { id: 23, userId: 2, name: 'Privat', shipClassId: 7, kind: 'SHIP', privateToUserId: 3, runtimeSystems: {}, user: { username: 'Fremd' }, location: { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 4, sx: 5, sy: 5 } } },
  ];
  const save = jest.fn(async (value: unknown) => value);
  const shipRepo = {
    findOne: jest.fn(async () => station),
    createQueryBuilder: jest.fn(() => queryBuilder(ships)),
  };
  const service = Object.assign(Object.create(SpacecraftScanService.prototype), {
    shipRepo,
    galaxyFieldRepo: { findOne: jest.fn(async (options: Row) => (options.where.cx === 8 && options.where.cy === 2 ? galaxyField : null)) },
    systemFieldRepo: { find: jest.fn(async () => [fieldRow]) },
    objectRepo: { find: jest.fn(async () => [star]) },
    colonyRepo: { createQueryBuilder: () => queryBuilder([]) },
    spacecraftCrewService: { hasEnoughCrew: async () => true },
    runtimeState: { initialize: (ship: Row) => ship.runtimeSystems },
    gameData: { getAllModules: () => [] },
    save,
  }) as SpacecraftScanService;
  return { service, station, save, galaxyField };
}

function freshTachyonScan(locationId: number) {
  return {
    TACHYON_SCANNER: { active: true, integrity: 100, lastScanAt: NOW, lastScanLocationId: locationId },
    LONG_RANGE_SENSORS: { active: true, integrity: 100 },
  };
}

describe('SpacecraftScanService.systemSensorScan (STU ShowSystemSensorScan)', () => {
  it('returns the whole system with its stars, fields and visible ships without charging EPS', async () => {
    const { service, station, save } = setup();

    const result = await service.systemSensorScan(10, 1, 8, 2);

    expect(save).not.toHaveBeenCalled();
    expect(station.energy).toBe(20);
    expect(result).toMatchObject({
      systemId: 4,
      systemName: 'Yavin',
      maxX: 6,
      maxY: 6,
      stars: [{ centerX: 3, centerY: 3, role: 'primary' }],
      fields: [{ id: 501, sx: 2, sy: 3 }],
    });
    expect(result.ships.map((ship) => ship.id)).toEqual([20]);
    expect(result.ships[0]).toMatchObject({ name: 'Sichtbar', ownerName: 'Fremd', isOwn: false, x: 2, y: 3 });
  });

  it('reveals cloaked ships only while the station has a fresh tachyon scan at its location', async () => {
    const { service } = setup({ runtimeSystems: freshTachyonScan(1) });

    const result = await service.systemSensorScan(10, 1, 8, 2);

    expect(result.ships.map((ship) => ship.id)).toEqual([20, 21]);
  });

  it('never shows RPG-hidden or private ships, even with a tachyon scan', async () => {
    const { service } = setup({ runtimeSystems: freshTachyonScan(1) });

    const result = await service.systemSensorScan(10, 1, 8, 2);

    expect(result.ships.map((ship) => ship.id)).not.toContain(22);
    expect(result.ships.map((ship) => ship.id)).not.toContain(23);
  });

  it.each([
    ['inactive long-range sensors', { runtimeSystems: { LONG_RANGE_SENSORS: { active: false, integrity: 100 } } }, 8, 2, 'Langstreckensensoren sind nicht aktiv'],
    ['another station role', { stationRole: 'DEPOT_SMALL' }, 8, 2, 'Nur eine Sensorphalanx kann Sensorscans durchführen'],
    ['a field beyond the LSS range', {}, 8, 9, 'Zielfeld liegt außerhalb der Sensorreichweite'],
    ['a field without a star system', {}, 8, 2, 'Auf dem Feld liegt kein Sternensystem'],
  ])('rejects %s', async (_case, overrides, x, y, message) => {
    const { service, galaxyField } = setup(overrides as Row);
    if (message === 'Auf dem Feld liegt kein Sternensystem') {
      (galaxyField as Row).starSystem = null;
    }
    await expect(service.systemSensorScan(10, 1, x as number, y as number)).rejects.toThrow(message as string);
  });

  it('rejects a station that already sits inside a system', async () => {
    const { service } = setup({
      location: { id: 1, kind: 'SYSTEM_FIELD', systemField: { sx: 1, sy: 1, starSystemId: 4 } },
    });
    await expect(service.systemSensorScan(10, 1, 8, 2)).rejects.toThrow('nur außerhalb eines Systems');
  });
});
