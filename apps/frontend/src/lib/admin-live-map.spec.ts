import type { AdminLiveMapDto, AdminLiveMapSignatureDto, AdminLiveMapSpacecraftDto } from '@swuniverse/shared';
import {
  animatedPosition,
  buildIndex,
  formatAge,
  formatDuration,
  dedupeSignatures,
  filterEntities,
  requestSignatureAge,
  selectedCourse,
  signatureColor,
  stormClusters,
  stormVector,
  traceDirection,
  type LiveMapFilter,
} from './admin-live-map';

const NOW = 1_800_000_000_000;
const owner = { shipClassId: 5, shipClassKey: null, userId: 1, userName: 'Vader', allianceId: 7, allianceName: 'Imperium' };

function ship(id: number, extra: Partial<AdminLiveMapSpacecraftDto> = {}): AdminLiveMapSpacecraftDto {
  return {
    id, name: `S${id}`, kind: 'SHIP', className: 'Jäger', cx: 1, cy: 1, inSystem: false,
    systemName: null, cloaked: false, rpgHidden: false, ...owner, ...extra,
  };
}

function trace(id: number, extra: Partial<AdminLiveMapSignatureDto> = {}): AdminLiveMapSignatureDto {
  return {
    id, spacecraftId: 100, spacecraftName: 'S100', className: 'Jäger', cx: 1, cy: 1,
    time: NOW - 60_000, fromDirection: null, toDirection: 'EAST', inSystem: false,
    systemName: null, cloaked: false, ...owner, ...extra,
  };
}

function data(extra: Partial<AdminLiveMapDto> = {}): AdminLiveMapDto {
  return {
    generatedAt: NOW, layer: { id: 1, name: 'L', width: 5, height: 5 }, spacecraft: [],
    flightSignatures: [], selectedShipSignatures: [], signatureLimit: 10000, maxSignatureAge: 172800,
    anomalies: [], ...extra,
  };
}

const filter = (extra: Partial<LiveMapFilter> = {}): LiveMapFilter => ({
  maxSignatureAge: 900, signatureSince: 0, contactMovementSince: 0,
  userIds: new Set(), allianceIds: new Set(), ...extra,
});

describe('admin live map model', () => {
  it('derives the trace direction from the exit or the flipped entry side', () => {
    expect(traceDirection({ fromDirection: 'WEST', toDirection: 'NORTH' })).toBe('NORTH');
    expect(traceDirection({ fromDirection: 'WEST', toDirection: null })).toBe('EAST');
    expect(traceDirection({ fromDirection: null, toDirection: null })).toBeNull();
  });

  it('keeps the newest trace per ship, field and direction and drops directionless ones', () => {
    const kept = dedupeSignatures([
      trace(1, { time: NOW - 5000 }),
      trace(2, { time: NOW - 1000 }),
      trace(3, { toDirection: 'SOUTH' }),
      trace(4, { toDirection: null }),
    ]);
    expect(kept.map((t) => t.id).sort()).toEqual([2, 3]);
  });

  it('filters contacts and traces by user or alliance, age, since-threshold and movement', () => {
    const payload = data({
      spacecraft: [ship(100), ship(200, { userId: 2, allianceId: null, allianceName: null })],
      flightSignatures: [
        trace(1),
        trace(2, { spacecraftId: 300, time: NOW - 3_600_000 }),
        trace(3, { spacecraftId: 200, userId: 2, allianceId: null, cx: 2 }),
      ],
    });
    const all = buildIndex(payload, filter(), NOW);
    expect(all.contactCount).toBe(2);
    expect(all.signatureCount).toBe(2); // the 1 h old trace is older than 15 min
    expect(all.signatureFields).toBe(2);

    expect(buildIndex(payload, filter({ allianceIds: new Set([7]) }), NOW).contactCount).toBe(1);
    expect(buildIndex(payload, filter({ userIds: new Set([2]) }), NOW).signatures.map((t) => t.id)).toEqual([3]);
    expect(buildIndex(payload, filter({ signatureSince: NOW - 30_000 }), NOW).signatureCount).toBe(0);
    // Only ships that left a trace since the threshold count as contacts.
    const moved = buildIndex(payload, filter({ contactMovementSince: NOW - 90_000 }), NOW);
    expect([...moved.fields.values()].flatMap((f) => f.spacecraft.map((s) => s.id)).sort()).toEqual([100, 200]);
    expect(buildIndex(payload, filter({ contactMovementSince: NOW - 30_000 }), NOW).contactCount).toBe(0);
  });

  it('lists users and alliances with contact and trace counts', () => {
    const { users, alliances } = filterEntities(
      data({ spacecraft: [ship(100)], flightSignatures: [trace(1), trace(2, { spacecraftId: 101, userId: 2, userName: 'Anakin', allianceId: null })] }),
      filter(),
      NOW,
    );
    expect(users).toEqual([
      { id: 2, name: 'Anakin', contacts: 0, traces: 1 },
      { id: 1, name: 'Vader', contacts: 1, traces: 1 },
    ]);
    expect(alliances).toEqual([{ id: 7, name: 'Imperium', contacts: 1, traces: 1 }]);
  });

  it('colours traces like STU', () => {
    const context = { now: NOW, maxSignatureAge: 900, fieldHeat: 1, maxHeat: 1 };
    expect(signatureColor('age', trace(1, { time: NOW }), context)).toBe('hsl(135, 88%, 62%)');
    expect(signatureColor('age', trace(1, { time: NOW - 900_000 }), context)).toBe('hsl(40, 88%, 62%)');
    expect(signatureColor('direction', trace(1), context)).toBe('#57d68d');
    expect(signatureColor('alliance', trace(1, { allianceId: null }), context)).toBe('#f8f8ff');
    expect(signatureColor('user', trace(1, { cloaked: true }), context)).toBe('#d98cff');
    expect(signatureColor('heatmap', trace(1), { ...context, fieldHeat: 5, maxHeat: 5 })).toBe('hsl(0, 88%, 48%)');
  });

  it('builds one weighted movement arrow per ion storm', () => {
    const movement = { directionInDegrees: 90, velocity: 2, movementType: 'STATIC' as const };
    const anomaly = { type: 'ION_STORM', typeName: 'Ionensturm', rootId: 9, movement };
    const [cluster] = stormClusters([
      { ...anomaly, id: 1, cx: 1, cy: 1, remainingTicks: 1 },
      { ...anomaly, id: 2, cx: 3, cy: 1, remainingTicks: 3 },
      { id: 3, type: 'SUBSPACE_ELLIPSE', typeName: 'E', rootId: 3, cx: 5, cy: 5, remainingTicks: 1 },
    ]);
    expect(cluster).toMatchObject({ rootId: 9, count: 2, centerX: 2, centerY: 0.5 });
    expect(stormVector(movement).x).toBeCloseTo(2);
    expect(stormVector(movement).y).toBeCloseTo(0);
    expect(stormVector({ ...movement, velocity: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('requests enough signature age for older thresholds', () => {
    expect(requestSignatureAge(filter(), NOW)).toBe(900);
    expect(requestSignatureAge(filter({ signatureSince: NOW - 3_600_000 }), NOW)).toBe(3604);
    expect(requestSignatureAge(filter({ contactMovementSince: NOW - 10 * 86_400_000 }), NOW)).toBe(172800);
  });

  it('builds the selected course from aged-in, directed traces and ends at the current position', () => {
    const traces = [
      trace(2, { cx: 2, time: NOW - 1000 }),
      trace(1, { cx: 1, time: NOW - 2000 }),
      trace(3, { cx: 2, time: NOW }),
      trace(4, { cx: 9, time: NOW - 3_600_000 }), // older than the 15 min filter
      trace(5, { cx: 8, toDirection: null }), // no direction
      trace(6, { cx: 7, spacecraftId: 999 }), // another ship
    ];
    expect(selectedCourse([...traces, traces[0]], 100, { cx: 3, cy: 1 }, filter(), NOW)).toEqual([
      { cx: 1, cy: 1 },
      { cx: 2, cy: 1 },
      { cx: 3, cy: 1 },
    ]);
  });

  it('glides contacts with an ease-out over 900 ms', () => {
    const animation = { fromX: 0, fromY: 0, toX: 100, toY: 50, started: 1000 };
    expect(animatedPosition(animation, 1000)).toEqual({ x: 0, y: 0 });
    expect(animatedPosition(animation, 1450).x).toBeCloseTo(87.5);
    expect(animatedPosition(animation, 5000)).toEqual({ x: 100, y: 50 });
  });

  it('formats ages and request durations like STU', () => {
    expect([formatAge(59.9), formatAge(119), formatAge(7199)]).toEqual(['59s', '1m', '1h']);
    expect([formatDuration(248.4), formatDuration(1234), formatDuration(12345)]).toEqual(['248ms', '1.2s', '12s']);
  });
});
