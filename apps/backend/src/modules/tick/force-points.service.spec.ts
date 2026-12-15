import {
  FORCE_POINTS_PER_TEMPLE,
  ForcePointsService,
  TEMPLE_ACCOUNT_LIMIT,
  TEMPLE_BUILDING_IDS,
} from './force-points.service';

describe('ForcePointsService', () => {
  function createService() {
    const dataSource = { query: jest.fn(async () => []) };
    return { service: new ForcePointsService(dataSource as never), dataSource };
  }

  it('credits one force point per active, finished temple and tick, at most two temples per account', async () => {
    const { service, dataSource } = createService();

    await service.awardTick([5, 9]);

    expect(dataSource.query).toHaveBeenCalledTimes(1);
    const [sql, params] = dataSource.query.mock.calls[0] as unknown as [
      string,
      unknown[],
    ];
    expect(sql).toContain('"forcePoints" = u."forcePoints" + t."temples" * $3');
    expect(sql).toContain('f."isActive" = true');
    expect(sql).toContain('f."isBuilding" = false');
    expect(sql).toContain('c."isAbandoned" = false');
    expect(sql).toContain('LEAST(COUNT(*), $2)');
    expect(params).toEqual([
      TEMPLE_BUILDING_IDS,
      TEMPLE_ACCOUNT_LIMIT,
      FORCE_POINTS_PER_TEMPLE,
      [5, 9],
    ]);
  });

  it('covers the Jedi and Sith temples with their hidden variants', () => {
    expect(TEMPLE_BUILDING_IDS).toEqual([800300365, 800300366, 800300367, 800300368]);
    expect(TEMPLE_ACCOUNT_LIMIT).toBe(2);
    expect(FORCE_POINTS_PER_TEMPLE).toBe(1);
  });

  it('excludes nobody when no vacationers are given', async () => {
    const { service, dataSource } = createService();

    await service.awardTick();

    const params = (dataSource.query.mock.calls[0] as unknown as [string, unknown[]])[1];
    expect(params[3]).toEqual([]);
  });
});
