import { FlightSignatureService, isSubspaceTraceHighlighted } from './flight-signature.service';

describe('FlightSignatureService', () => {
  const repo = {
    find: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
    delete: jest.fn(),
  };
  const classes = {
    findById: jest.fn().mockResolvedValue({ id: 4, name: 'Korvette' }),
  };
  const service = new FlightSignatureService(repo as any, classes as any);

  beforeEach(() => jest.clearAllMocks());

  it('creates departure and arrival signatures with opposite directions', async () => {
    await service.createMovement(
      { id: 9, userId: 2, name: 'Nova', shipClassId: 4 } as any,
      { id: 10 } as any,
      { id: 11 } as any,
      'EAST',
    );
    expect(repo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        locationId: 10,
        toDirection: 'EAST',
        fromDirection: null,
      }),
      expect.objectContaining({
        locationId: 11,
        fromDirection: 'WEST',
        toDirection: null,
      }),
    ]);
  });

  it('applies STU visibility windows and keeps only the latest signature per ship', async () => {
    const now = new Date('2026-10-22T12:00:00Z');
    repo.find.mockResolvedValue([
      row(1, 2, false, 13, now),
      row(1, 2, false, 2, now),
      row(2, 3, false, 25, now),
      row(3, 4, true, 13, now),
      row(4, 5, true, 19, now),
      row(5, 1, false, 1, now),
    ]);
    const result = await service.getVisibleAt(8, 1, now, true);
    expect(result.signatures).toEqual([
      expect.objectContaining({
        spacecraftId: 1,
        spacecraftName: null,
        shipClassName: 'Korvette',
      }),
    ]);
    expect(result.fadedSignatures).toEqual({ uncloaked: 1, cloaked: 1 });
  });

  it('hides cloaked trails without a scan and expires them exactly at 18 hours', async () => {
    const now = new Date('2026-10-22T12:00:00Z');
    repo.find.mockResolvedValue([
      row(1, 2, true, 18 - 1 / 3600000, now),
      row(2, 2, true, 18, now),
      row(3, 2, true, 19, now),
    ]);
    expect(await service.getVisibleAt(8, 1, now)).toEqual({
      signatures: [],
      fadedSignatures: { uncloaked: 0, cloaked: 0 },
    });
    expect(
      (await service.getVisibleAt(8, 1, now, true)).fadedSignatures.cloaked,
    ).toBe(1);
  });

  it('countVisibleAt agrees with getVisibleAt(includeCloaked) per location', async () => {
    const now = new Date('2026-10-22T12:00:00Z');
    const at = (loc: number, r: any) => ({ ...r, locationId: loc });
    const rows = [
      at(8, row(1, 2, false, 13, now)), // faded
      at(8, row(1, 2, false, 2, now)), // newer row of ship 1 wins: visible
      at(8, row(2, 3, false, 49, now)), // expired
      at(8, row(3, 4, true, 13, now)), // cloaked, visible
      at(8, row(4, 5, true, 19, now)), // cloaked, expired
      at(8, row(5, 1, false, 1, now)), // own
      at(9, row(1, 2, false, 30, now)), // other location: faded
    ];
    repo.find.mockImplementation(async (q: any) => {
      const ids: number[] = [].concat(
        q.where.locationId.value ?? q.where.locationId,
      );
      return rows.filter((r) => ids.includes(r.locationId));
    });
    const counts = await service.countVisibleAt([8, 9, 10], 1, now);
    for (const loc of [8, 9]) {
      const v = await service.getVisibleAt(loc, 1, now, true);
      expect(counts.get(loc) ?? 0).toBe(
        v.signatures.length +
          v.fadedSignatures.uncloaked +
          v.fadedSignatures.cloaked,
      );
    }
    expect(counts.get(8)).toBe(2); // ship 1 visible, ship 3 cloaked+faded
    expect(counts.get(9)).toBe(1);
    expect(counts.has(10)).toBe(false);
    expect(await service.countVisibleAt([], 1, now)).toEqual(new Map());
  });

  it('getVisibleAtLocations flattens the uncloaked visible signatures of several locations', async () => {
    const now = new Date('2026-10-22T12:00:00Z');
    const at = (loc: number, r: any) => ({ ...r, locationId: loc });
    const rows = [
      at(8, row(1, 2, false, 2, now)),
      at(8, row(3, 4, true, 1, now)), // cloaked: never listed
      at(9, row(2, 3, false, 5, now)),
    ];
    repo.find.mockImplementation(async (q: any) => {
      const ids: number[] = [].concat(q.where.locationId.value ?? q.where.locationId);
      return rows.filter((r) => ids.includes(r.locationId));
    });
    const visible = await service.getVisibleAtLocations([8, 9], 1, now);
    expect(visible.map((s) => s.spacecraftId).sort()).toEqual([1, 2]);
    expect(await service.getVisibleAtLocations([], 1, now)).toEqual([]);
  });

  it('deletes signatures older than 48 hours', async () => {
    const now = new Date('2026-10-22T12:00:00Z');
    await service.deleteExpired(now);
    expect(repo.delete).toHaveBeenCalledWith(
      expect.objectContaining({ createdAt: expect.anything() }),
    );
  });
});

function row(
  id: number,
  userId: number,
  isCloaked: boolean,
  ageHours: number,
  now: Date,
) {
  return {
    id,
    spacecraftId: id,
    userId,
    isCloaked,
    shipClassId: 4,
    shipClassName: 'Korvette',
    spacecraftName: 'Nova',
    fromDirection: 'WEST',
    toDirection: null,
    createdAt: new Date(now.getTime() - ageHours * 60 * 60 * 1000),
  };
}

describe('isSubspaceTraceHighlighted', () => {
  it('highlights the analysed trace only between 3 and 10 minutes after the start (STU)', () => {
    const start = new Date('2026-12-13T12:00:00.000Z');
    const at = (minutes: number) => start.getTime() + minutes * 60_000;
    expect(isSubspaceTraceHighlighted(null, at(5))).toBe(false);
    expect(isSubspaceTraceHighlighted(start, at(2.9))).toBe(false);
    expect(isSubspaceTraceHighlighted(start, at(3))).toBe(true);
    expect(isSubspaceTraceHighlighted(start, at(10))).toBe(true);
    expect(isSubspaceTraceHighlighted(start, at(10.1))).toBe(false);
  });
});
