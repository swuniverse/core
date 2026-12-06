import {
  activePrimaryEvent,
  mayDrawHuttenMission,
  primaryEventWindows,
} from './hutten-daily.events';

// Ziehung ist 03:00 Berlin; Winter 02:00 UTC, Sommer 01:00 UTC.
const draw = (isoDay: string, summer = false) =>
  new Date(`${isoDay}T0${summer ? 1 : 2}:00:00Z`);

describe('primäre Events blockieren den Hutten-Auftrag', () => {
  it('berechnet die Zeiträume wie der Saison-Service', () => {
    expect(primaryEventWindows(2026)).toEqual([
      { key: 'LIFE_DAY_GIFT', opensOn: '2026-12-01', expiresOn: '2026-12-25' },
      { key: 'SPRING_CAPSULE', opensOn: '2026-04-05', expiresOn: '2026-04-12' },
    ]);
  });

  it.each(['2026-12-01', '2026-12-15', '2026-12-24'])(
    'blockiert zu Weihnachten (%s)',
    (day) => {
      expect(activePrimaryEvent(draw(day))).toBe('LIFE_DAY_GIFT');
      expect(mayDrawHuttenMission(draw(day))).toBe(false);
    },
  );

  it.each(['2026-11-30', '2026-12-25', '2026-12-31'])(
    'lässt außerhalb von Weihnachten zu (%s)',
    (day) => {
      expect(mayDrawHuttenMission(draw(day))).toBe(true);
    },
  );

  it.each(['2026-04-05', '2026-04-08', '2026-04-11'])(
    'blockiert zu Ostern (%s, Ostersonntag ist der 5. April 2026)',
    (day) => {
      expect(activePrimaryEvent(draw(day, true))).toBe('SPRING_CAPSULE');
      expect(mayDrawHuttenMission(draw(day, true))).toBe(false);
    },
  );

  it.each(['2026-04-04', '2026-04-12'])(
    'lässt direkt vor und nach Ostern zu (%s)',
    (day) => {
      expect(mayDrawHuttenMission(draw(day, true))).toBe(true);
    },
  );

  it('blockiert nicht, wenn die Saison-Events abgeschaltet sind', () => {
    expect(mayDrawHuttenMission(draw('2026-12-10'), false)).toBe(true);
  });

  it('rechnet in Berlin-Zeit: 30.11. 23:30 UTC ist schon der 1.12.', () => {
    expect(
      activePrimaryEvent(new Date('2026-11-30T23:30:00Z')),
    ).toBe('LIFE_DAY_GIFT');
  });
});
